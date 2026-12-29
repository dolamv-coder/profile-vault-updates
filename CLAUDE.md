# FAFO (formerly Orbit, before that Profile Vault)

FAFO is a desktop app for keeping shopping profiles, cards, store logins and
orders, encrypted locally. It was called Profile Vault until version 1.9.36 and
Orbit until 1.9.75, so older code, storage keys (`pv-license`, `orbit-…`), license
keys (`PVLT-…`), the workers' names and addresses (`orbit-license`,
`*.orbit-app.workers.dev`) and this repo's name still say "profile vault" or
"orbit", and most of this file still says Orbit. Keep those names as they are:
changing them breaks installed copies.

**This repo is public.** Never commit secrets, private keys, tokens or `.env`
files here, or a real person's name, address, phone number or email: pages, tests and notes use sample data.

## What this repo is

The release feed for installed copies of Orbit. It is not the full source tree.

- `index-<version>.html`: the whole app UI for that version, one self-contained
  HTML file (inline CSS and JS). Old versions are kept.
- `update.json`: points installed apps at the current release (`version`,
  `url`, `sha256`, `signature`, `notes`, `publishedAt`). Apps accept an update
  only if the signature verifies against the publisher key built into them.
- `web-update.json`: the same, signed the same way, for the web version (app.fafoaco.com, `web-worker/`): its own
  feed since 2026-10-11, so the web gets releases while desktop updates are paused (they were from 2026-10-11 to
  2026-10-15).
- `channels.json`: `{"desktop": "paused", "version", "sha256", "feedSha256"}` keeps `update.json` (installed apps)
  byte for byte on that release (`feedSha256` is the sha256 of `update.json` itself; the checks refuse any other
  `update.json`, a copied, re-signed or edited one too); `{"desktop": "follow"}` lets installed apps follow releases
  again. It's required, and anything else in it fails the checks. **Installed apps follow releases again since
  2026-10-15** (the owner: "Sync up desktop and website"; 1.9.126 brought them up from 1.9.112). The owner had paused
  them on 2026-10-11 ("paused desktop updates until further notice. work only on fafoaco website"). Don't pause them
  again, publish a desktop download ("Release desktop app") or change `desktop/` unless the owner asks.
- `licenses.json`: signed list of SHA-256 hashes of license keys made by hand,
  fetched by the app from
  `raw.githubusercontent.com/dolamv-coder/profile-vault-updates/main/licenses.json`.
  Each hash is `sha256("pvlt:" + normalized key)`. `body` is signed with
  ECDSA P-256 (the public key is `LICENSE_PUB` in the HTML). Apps work offline
  for 30 days after their last successful check. From 1.9.83 they also try the
  license worker's copy (`/mirror/licenses.json`) when GitHub's can't be reached.
- `license-worker/`: the Cloudflare Worker (`orbit-license`, D1 database) that
  hands out keys automatically after "Continue with Discord" (app 1.9.41+).
  It serves a second signed list in the same format at `/licenses`, signed with
  its own key (public half is `LICENSE_AUTO_PUB` in the HTML). The app saves which
  list a key came from as `src` (`"gh"` or `"auto"`) in the `pv-license` record.
  With `REQUIRE_APPROVAL = "true"` (in `wrangler.toml`) sign-ins become requests
  posted to `DISCORD_WEBHOOK_URL`, approved or denied at `/review/:discord_id`;
  `/discord/status` then answers `review` until decided. 1.9.42+ keeps waiting on
  `review`; 1.9.41 shows the message and asks the user to try again later.
  Since 2026-10-11 (the owner's request: buyers should go on to make profiles online) a sign-in started by the web
  version (page 1.9.111+ sends its address as `web` with `/discord/start`; only `WEB_APPS`, kept in the sign-in's
  `state` as `.w<n>`, nothing new stored) ends on a page with **Back to FAFO** (`backToWeb`), on every page it can end on
  (issued, waiting for approval, failed, loaded again, expired, Already done): in the tab FAFO opened (it went through
  discord.com, so more than one page of history) it closes the tab, back to the FAFO tab, now at the master password, or
  where the browser won't, opens FAFO in it, which picks the sign-in up by itself; a tab with one page (the Discord app
  handing the sign-in to the browser) opens FAFO at once rather than closing back into Discord, and the page says to go
  back to FAFO in the Discord app or other browser where it was signed in. A request waiting for approval reloaded after
  15 minutes says Request sent, not expired (`REVIEW_TTL_MS`). The desktop app's sign-in pages are as before.
  Since 2026-11-17 (the owner: "I want to revamp how new users get their license keys. Before a key is issue, I want users
  to read the terms and conditions, accepts it then a key will be generated for them to use", then "Keep approval, I already
  have the terms set up on FAFO discord, only new users accept") a **new user** (no `licenses` row, no `applications` row
  whatever its status, no `terms_accepts` row) reads FAFO's **Terms of Service** after Discord's checks (bots, account age,
  and FAFO's Discord server, below, still first): the callback puts the sign-in at status `terms`, with who signed in in `terms_asks` (by
  its `r`; loaded again it shows them from there, never exchanging the code again), and shows `termsAskPage`: `TERMS` from
  `license-worker/src/terms.js`, word for word as the owner posted them in FAFO's Discord (keep it so), who signed in, a box
  (I've read and agree…), Accept and continue (off until ticked; the worker checks the box too) and Decline (an outline).
  Only the browser Discord sent back answers them: the state isn't a secret (whoever called `/discord/start` has it), so
  the ask keeps a `nonce` the form carries and `code_hash` (SHA-256 of Discord's code), the page loaded again shows the form
  and the name only with that code (`termsOwned`), and anyone else gets `termsElsewhere` (403, no name, nothing changed; the
  review's repro: a link to Discord with someone else's state let its maker accept the terms in the victim's name). `POST
  /discord/terms` (`termsPost`; the form capped at 2 KB, the state and nonce never logged) takes the ask first (by its
  nonce), in one D1 batch with the acceptance (`terms_accepts`: the first one kept, with its `version` and `accepted_at`),
  so a double press finishes it once (the other waits for its outcome, `signInPage`), then goes on through `finishSignIn`,
  the tail the callback uses for everyone else (approval on: `ensureApplication`, `review`, Request sent; off: the key), so
  those pages are byte for byte as before; without the box it's 400 with the terms again; Decline is status `error` ("You
  need to accept FAFO's Terms of Service to get a key…", the page "Terms not accepted"). The page's script sends the form
  once (never by turning the pressed button off, which drops `action`), so a double click shows the first press's page,
  with the key when approval is off. Past 15 minutes from Continue with Discord (`REQUEST_TTL_MS`) it has expired, and a
  sign-in past the terms gets the callback's page for its status (Back to FAFO for the web); `GET /discord/terms` is 405
  with a line saying there's nothing to show. `/discord/status` answers `pending` at `terms`. The channel's request
  (`reviewMessage`, also when `decide` edits it), the review page (whose Requested line is Eastern now too) and
  `/admin/applications` (`terms: {version, at}`, null for one from before) say "Accepted the Terms of Service (November 13,
  2026 version) on Nov 17, 2026, 2:05 PM EST" (`termsLine`, `etWhen`: US Eastern); with approval off, the 🔑 notice
  (`issueLicense`) and `/admin/licenses` do; requests and keys from before say nothing new. `GET /terms` shows them to
  anyone, with no form (cached 5 minutes). Changing them is a new
  `version` in `terms.js`: only new users accept, so no one is asked again. Worker only: no new page, and every app version,
  desktop and web, gets it, since it all happens in the browser after Discord.
  Also since 2026-11-17 (the owner: "require new users to be in my discord server", with its ID and invite) **new users must be
  in FAFO's Discord server**: `REQUIRED_GUILD_ID` (wrangler.toml, `1542410391219605544`) is checked only for an account with no
  key and no denied request, after the key lookups (a key holder who left, or was kicked, gets their key back: a key is turned
  off by denying its request or `/admin/revoke`, never by leaving the server); a non-member gets **Join the server first**
  (`JOIN_MSG`, "You need to be a member of FAFO's ACO server on Discord…", the request's error the app shows too) with a
  **Join FAFO's ACO** button to `REQUIRED_GUILD_INVITE` (`https://discord.gg/VRk2fGe3xN`; `inviteUrl` takes only an https
  discord.gg or discord.com/invite address) before the terms, and a server list Discord doesn't give is a failed sign-in
  ("Couldn't check your Discord servers", 502), never "join first". And every page the worker draws (`page()`) is headed by
  FAFO ACO's logo (the owner: "use the FAFO ACO logo too"), `logoSVG` imported from `web-worker/src/brand.js` (one source with
  the front page) in its dark colours, where Bruno Ace SC wrote FAFO; screen readers read "FAFO ACO".
  It also keeps each license's slot limit (default 20 switched on at once on the
  Submit page, app 1.9.46+): `/slots/limit` and `/slots/request` take the license
  key as `Authorization: Bearer`, and requests are approved at `/slots/review/:id`.
  Since 2026-11-18 (the owner, with a screenshot of Request more slots' "Slots you need in total": "Let's change this slot
  request window. Each retailer should have their own slot request. Example: Costco --- 10, Pokemon Center --- 15, Target
  --- 30", then "the 20 slots cap should be per store") **each store has its own slot limit**, at Target, Pokémon Center and
  Costco (`SLOT_STORES`): its row in D1 `slot_store_limits` (by `key_hash` and store; a new table), else the license's one
  number from before in `slot_limits` (the owner chose that buyers they'd raised keep it at each store, so no one has fewer
  than before; nothing writes `slot_limits` any more), else `DEFAULT_SLOT_LIMIT`, 20 at each store now (`storeLimits`).
  - **`GET /slots/limit`** answers `{limit, stores:{target, pokemoncenter, costco}, base, request, canRequest}`. `base` is
    what a store with no number of its own has. `limit` is the smallest store's: the one limit a FAFO before 1.9.158 reads,
    which lets the buyer set each store's cap while nothing here counts a batch's slots per store, so given the sum it would
    let 60 go to one store (the review of 1.9.158). `request` (`slotRequestOut`) adds `stores: {k: {current, requested,
    granted}}` from D1 `slot_request_stores` (a new table); `slot_requests` keeps the sums, for older pages and `/admin`. On
    a monthly plan the answer is as before: the plan's one number, with no `stores`.
  - **`POST /slots/request`** takes `{stores:{target, pokemoncenter, costco}, name, note}` from page 1.9.158: each a whole
    number from that store's limit up to `SLOT_MAX` (500), one left out keeping its limit, and at least one raised, else 400
    with a sentence ("Target's limit is 30 now: ask for 30 or more there.", "Ask for more than its limit at one store at
    least (now Target 20 · Pokémon Center 20 · Costco 20)."). A FAFO before 1.9.158 sends `{requested, name, note}`, one
    total: more than its `limit` and at most 500, kept with each store asking for its limit now and the total in
    `slot_requests.requested`, so the owner picks each store's number. The rest is as before: 401, 409 on a monthly plan, 503
    with no webhook, a request already waiting answered without a new one, 3 a day (429).
  - **The channel's message** (`slotMessage`) names each store: "Target 20 → **30** · Pokémon Center 20 → **25** · Costco
    stays 20", or for a total "Asked for **25** slots in total, from 20 (an older FAFO asks for one number for every store):
    you choose each store's when you approve" (`slotTotalWords`). The owner's decision edits it to "✅ **Approved: Target 30 ·
    Pokémon Center 25 · Costco 20**" or "⛔ **Slot request denied**", with Change decision.
  - **The review page** (`slotReview`; Requested in Eastern time, `etWhen`) has a table (class `lim`, never `sr`, which
    `page()` hides): Store, Now (Before once decided), Asked (green above its limit; "–" for a total) and Allow, a box per
    store (`n_target`, `n_pokemoncenter`, `n_costco`) starting at what was asked. Each must be 1 to 500, or nothing changes.
    Approve (then Change amounts) writes the three `slot_store_limits` rows, the request (`granted` the sum) and each store's
    `granted` in one D1 batch. Deny after approving puts each store back to the limit it had when asked: the batch reads
    whether it was approved itself, so an Approve committing at the same moment never leaves its numbers on a denied request
    (the review of 1.9.158). A request from before 2026-11-18 gets its rows the first time its page opens (`slotRequestRows`,
    `INSERT OR IGNORE`) and reviews the same way, saying it "asked for 40 slots, from 20, before each store had its own
    limit".
  - `/admin/slots` adds `stores`, `storeLimits` (each license with a number of its own at a store: its stores, `base`,
    `total` and `limit`) and each request's `stores`. Assigned accounts follow Target's and Pokémon Center's limits
    (`accountLimit`, below). Page 1.9.158 below.
  From 1.9.47, Submit sends slots straight to the owner's channel. 1.9.47–1.9.51 seal them for the
  owner's collecting key (`GET /submit/key`; the owner offers it from Settings → Password and
  sharing and confirms it at `/submit/review/:id`), and `POST /submissions` posts the sealed
  `PVSUB1.` code as a `.txt` attachment. From 1.9.52, at the owner's request, a licensed desktop
  app sends `POST /submissions {csv, …}` instead: no key needed, posted as a `.csv` attachment in
  plain text (Export → CSV's columns, so full card numbers, CVVs, and store and email passwords go
  to the channel). The worker keeps no copy, and a recipient set by hand still gets a sealed code.
  From 1.9.53 the app sends `POST /submissions {files, …}` instead, in the owner's format: for each
  store, its slots as a `.csv` with exactly the 23 columns in `SLOT_COLS` (profile_name, first_name,
  last_name, email, phone_num, cc_*, shipping_*, billing_*), one row per slot, and that store's
  logins as `email:password` lines in a separate `.txt`, in the same order as the first rows. The
  worker names them `orbit-slots-<time>-<sender>-<store>.csv` and `…-<store>-logins.txt`, 10
  attachments per message. Slots without a store login come after those rows.
  Since 2026-10-06 (the owner's choice) each store's slots also go out as an AYCD profile list,
  `…-<store>-aycd.json`, posted just before its CSV, with the same rows in the same order and laid out
  as AYCD exports a profile (`name, notes, billingAddress, shippingAddress, paymentDetails,
  sameBillingAndShippingAddress, onlyCheckoutOnce, matchNameOnCardAndAddress`; states and countries
  written out). App 1.9.87+ sends it (`kind: "aycd"`, `slotAycd`), with the card's own name and Only one
  checkout; for older apps the worker makes it from the CSV (`aycdFromCsv`), with the billing name as
  the name on card. A list that doesn't have one profile for each CSV row is refused. Later on 2026-10-06 the owner
  dropped the CSV: the channel gets each store's AYCD list and its logins file only. Since 2026-10-07 (the owner's
  request: "a login:password is not required") Pokémon Center gets no logins file (`isPokemonCenterFile`, by the profiles
  file's `storeKey` or the store's name): its slots check out with the email on each AYCD profile. The file is still made,
  since `assignAccounts` counts its lines to find the assigned rows. The app still sends the CSV,
  which the worker reads to give out accounts and, for apps before 1.9.87, to make the AYCD list, and 1.9.91 says
  "AYCD files" where the app said "CSV files" (the Submit page and window, Send somewhere else, the seller's Discord note).
  Since 2026-10-09 (the owner's request, with a file Shikari made) each store's slots also go out as a Shikari profile
  CSV, made by the worker from that CSV once the accounts are in it (`shikariCsv`), so it comes from every app since 1.9.53:
  the same 23 columns (`SHIKARI_COLS`, `SLOT_COLS`), with the values as Shikari writes them (the month without a leading 0,
  a 4-digit year, the phone's 10 digits, the card number's digits, state and country codes, CRLF after every line), no
  `="…"` Excel text, and a cell that would start with `= + - @` losing those characters. The owner's Shikari file comes
  out of it byte for byte. Export profiles' Shikari (`toShikari`, page 1.9.150) is a copy of it, kept the same by
  `export-formats.test.mjs`, which runs this `shikariCsv`. And the files are named after the buyer (the name sent with the
  batch, else their Discord name, accents taken off; their Discord name whatever is typed since 2026-12-12, below) and the store: `<buyer>-<store>-aycd.json`, `-shikari.csv` and
  `-logins.txt`, in that order per store, where they were `orbit-slots-<time>-<name>-<store>-…`; 1.9.101 says "AYCD and
  Shikari files".
  Since 2026-11-18 (the owner: "whenever someone submit costco, can you have it sent to my discord as hayha format?", then
  "keep aycd but you can remove shikari format for costco submission" and "go ahead with the hayha file") **Costco's slots go
  out as AYCD and Hayha** (Stellar and Hayha since 2026-12-12, below): `<buyer>-costco-aycd.json`, then `<buyer>-costco-profile-hayha.Hayha` (named `-costco-hayha.Hayha` until
  2026-11-19, the owner: "label these submission as costco-profile-hayha") where its `-shikari.csv` was, then
  its logins (with each slot's inbox access on its line since 2026-11-19, below, and no `-imap.txt`); no Shikari CSV. A file is Costco's by its profiles file's `storeKey` (`costco` or
  `other:costco`) or a store named exactly Costco (`isCostcoFile`; "Costco Wholesale" keeps its Shikari CSV). The `.Hayha`
  file (`costcoHayha`, `hayhaFromCsv(text, sent, id)`, beside `shikariCsv`) is what Export profiles' HayhaAIO 2.0 writes
  (`toHayha`, page 1.9.150, which matched the owner's own Hayha export byte for byte), made from the store's slots CSV once
  the accounts are in it (the same rows, order and email column as its AYCD list): a JSON list, 2-space indent and no
  newline at the end; one `groupId` (a v4 UUID) for the batch's Costco profiles and an `id` each; the name on card, Only one
  checkout and billing-is-shipping taken from the page's own AYCD list (marked `app` when the page sent it, 1.9.87+), else
  the billing name, false, and whether the billing columns equal the shipping ones. `export-formats.test.mjs` runs the
  worker's `hayhaFromCsv` on the page's own slots CSV and AYCD list and wants the page's `toHayha` (ids swapped in), and
  without an AYCD list too. It's counted in the batch's `bytes` as it is, and in Discord's 10 a message as the Shikari CSV
  was. Every other store is unchanged.
  Since 2026-12-12 (the owner, with a Stellar AIO export and a screenshot of a Costco batch's `-costco-aycd.json` and
  `-costco-profile-hayha.Hayha`: "replace the json format with a format for stellar, like the one I uploaded above. it needs to
  be in that similar format for the bot to read the file"; shown a mockup, "ship it") **Costco's slots go out as Stellar and
  Hayha**: `<buyer>-costco-profile-stellar.json` where its `-aycd.json` was (first), then its `.Hayha` file and its logins, as
  before; no Costco AYCD file. The worker makes it for every app since 1.9.53 (`costcoStellar`: the aycd entry's place, built from
  the store's slots CSV, the profiles file it was paired with by store and key; `stellarFromCsv(text, sent)`, beside
  `hayhaFromCsv`), exactly as Export profiles' StellarAIO writes (`toStellar`, 1.9.132; the owner's upload had its layout byte
  for byte, `JSON.stringify(list, null, 2)`, no newline at the end): `profileName, email, phone, shipping, billingAsShipping,
  oneCheckoutPerProfile, billing, payment{cardName, cardType, cardNumber, cardMonth "07", cardYear "31", cardCvv}`, each
  address `firstName, lastName, country, address, address2, state, city, zipcode` with the country as the row has it (FAFO
  keeps its code) and the state as its code (`hayhaStateCode`), billing written out even when it's the shipping address, the
  phone as `hayhaPhone`'s (the page's `plainPhone`), the row's email (the account the slot checks out with). The name on card,
  card type, Only one checkout and billing-is-shipping come from the page's own AYCD list (`app`, 1.9.87+): its card type
  through `STELLAR_TYPES` (a Map: Visa, MasterCard, Amex, Discover, a RedCard as Visa; anything else "", never Object's own
  names); else the billing name, the type by the number (`AYCD_CARD`), false, and whether the billing columns equal the
  shipping ones. It's counted in the batch's `bytes` as posted, and in Discord's 10 a message as the AYCD list was.
  `export-formats.test.mjs` runs the worker's `stellarFromCsv` on the page's own slots CSV and AYCD list and wants the page's
  `toStellar` byte for byte, and without an AYCD list too; `e2e.mjs` checks the files, their order and text, the line, the
  bytes, and card types and states from a list and without one. Never put the owner's upload, which has a real person's
  details, in this repo. Since 2026-12-15 (the owner, circling #orbit-requests: "Can you do the same for orbit request?" and
  "Like this", to match the master list) **Costco's files go Hayha first in #orbit-requests**: its profiles (the Hayha file),
  then its logins, then its AYCD entry (the Stellar file), where it was Stellar, Hayha, logins; the worker reorders each
  contiguous Costco run of `posted` (stable sort, profiles → logins → aycd; `postedFile` has already dropped Costco's imap),
  so every app version's Costco submission comes out the same. Only Costco; other stores keep AYCD (.json), Shikari (.csv),
  logins. A store's SKU files still follow its last file (now the Stellar file), keeping the group together. The message's
  line says "Per store: its profiles for AYCD (.json) and Shikari (.csv), Costco's for Hayha (.Hayha) and Stellar (.json),
  with its logins…", or for a batch of only Costco "its profiles for Hayha (.Hayha) and Stellar (.json)" (`forBots`; "Stellar
  (.json) and Hayha (.Hayha)" from 2026-12-12 until then, "AYCD (.json) and Hayha" from 2026-11-18 to 2026-12-12). A store
  typed "Costco Wholesale" keeps its AYCD list and Shikari CSV. With no Costco AYCD file, FAFO's Import couldn't load a Costco batch until page 1.9.170,
  which reads the Stellar and Hayha files and Costco's logins lines (below), as the README says. Page 1.9.169 says so (below).
  Since 2026-12-29 (the owner, with a Valor profile file and its accounts: "learn these. Add these to Valor bot Orbit Request";
  a question chose Costco submissions; shown a mockup of the #orbit-requests post, "Build it") **Costco's slots also go out as a
  Valor profile file**, `<buyer>-costco-profile-valor.json`, right after the Stellar file (Hayha → logins → Stellar → Valor): the
  worker makes it from the same Costco slots CSV for every app since 1.9.53 (`costcoValor`, beside `costcoStellar`;
  `valorFromCsv(text, sent)`, beside `stellarFromCsv`), exactly as Export profiles → Valor writes a group (`toValor`, page
  1.9.131; an object keyed by a v4 UUID per profile, the key and its `id`, `JSON.stringify(out, null, 2)`): `name, email,
  phoneNumber` (`valorPhone`, a US/Canadian one 512-555-0100 else as typed), `billingSameAsShipping, oneCheckout, quickTask`,
  `card{holder, number` (`valorNumber`, fours, an Amex 4-6-5)`, expiration` (`valorExp`, MM/YY)`, cvv, type}`, `shipping,
  billing, id, totalSpent`, each address `firstName, lastName, addressLine1, addressLine2, city, countryName` (written out)`,
  countryCode, state` (written out)`, zipCode`. The card type is by the number alone (`VALOR_TYPE`, `valorBrand`:
  visa/mastercard/amex/discover, else "unknown", "" with no number — `toValor` reads it from the number, not the list), as the
  owner's Valor file showed (every card "visa"). The name on card, Only one checkout and billing-is-shipping come from the
  page's own AYCD list when it sent one (`app`, 1.9.87+), else the billing name, false, and whether billing equals shipping;
  the worker always has an AYCD entry per profiles file (`aycdFromCsv` for older apps), so the Valor file goes with every Costco
  batch, as the Stellar file does. It's counted in the batch's `bytes` as posted and in Discord's 10 a message as a file of its
  own. The `forBots` line names "Hayha (.Hayha), Stellar (.json) and Valor (.json)". Worker only — no new page or desktop
  download, and every app version gets it. Never put the owner's Valor file or its accounts, which have a real person's
  details, in this repo. `export-formats.test.mjs` runs the worker's `valorFromCsv` on the page's own slots CSV and AYCD list
  and wants the page's `toValor` byte for byte (ids swapped in), and without an AYCD list too; `e2e.mjs` checks the Valor file,
  its order, text, the line and the bytes, and that it's one of Discord's 10 a message.
  Since 2026-12-12 (the owner, with a screenshot of Submit's window and its Your name box: "with any submission, the name should
  be the same as the discord name"; shown mockups of the channel's message and of Submit's window, "yes build the discord name
  change") **every submission goes by the buyer's Discord name**: `sentBy(username, name, last4)` gives the license's Discord
  username (`lic.username`) whatever was typed, and only a key made by hand (no Discord name) the name typed. Batches say "📦 **N
  slots** from **@name** · license …XXXX" (no typed name beside it) with files `<discord name>-<store>-…` (`discordSlug`: the
  name as written, underscores and dots kept, `sam_sample-costco-profile-stellar.json`; a typed name as `buyerSlug` writes it,
  else `license-XXXX`), 1.9.52's single CSV and sealed codes `orbit-slots-<time>-<discord name>`; Interests sent on their own
  "🎯 **@name** sent their Interests" with "license …XXXX" under it and the same file names; pulls "🔻 … pulled by **@name** ·
  license …XXXX" and `orbit-pulled-<time>-<discord name>.txt`. The typed name is still kept in D1 (`submissions.name`, `pulls.name`)
  as before, as older FAFOs (1.9.98's `adoptBatches`) match their sends to batches by it, and the approval page, slot requests
  and the owner's own asks are unchanged. `GET /slots/limit` adds `discord` (the name, null for a key made by hand), which page
  1.9.170's Submit window shows (below). `e2e.mjs` checks every batch, pull and Interests message and file name by the Discord
  name, a key made by hand with a typed name (accents off) and with none, and a Discord name with a dot and an underscore
  (`ned.sample_x`).
  Since 2026-12-12 (the owner: "every time a buyer pull a profile back or submits a new profile then a new master list is
  automatically created and be send to my discord"; their choices: "In my own FAFO, once things go quiet, approved only", slots
  from before sent by each buyer's FAFO, and "build it for Costco only") the worker keeps what the owner's FAFO needs for a
  **master list** of every buyer's approved Costco slots still out, and can't read it (page 1.9.171 below):
  - **Kept sealed** for the owner's confirmed collecting key (`activeSubmitKey`, the PVSUB1 scheme FAFO's codes use;
    `sealForOwner`): each Costco batch posted to the channel (`masterKeepBatch`, once its message is recorded: each Costco
    profiles group's slots CSV, the page's own AYCD list when it sent one, and its logins as posted, `costcoLogins`), in D1
    `master_items` (new tables: `master_items`, `master_pulls`, `master_events`, `master_state`), `ok` once approved
    (`masterDecided`; deleted when declined; kept a year), only while it's on (the key confirmed and not turned off). Its
    Approve link goes out with its first message, so the row is written by one statement that reads the review's status
    (approved: kept approved, with its event; declined: not kept), and each approval's event is written once (`approve:` + id).
    Each group's logins are the logins file after it, before its store's next profiles file (`masterLoginsOf`). 1.9 MB
    sealed at most (D1 takes 2 MB a row).
  - **Pulls** of Costco slots (`masterPulled`, in `/pull` before anything is recorded; a failure there is 503, so the app
    sends it again) are a hash of the license's first 16 hex and the profile's name as `masterNorm` writes it
    (`masterPullHash`), never the name, and of the name it was sent under when page 1.9.171+ sends it (`sent`, a profile
    renamed since), with the batch the pulled copy went out in (page 1.9.171+, `batch`; kept once per name and batch, whatever
    attempt wrote it), so it drops that copy only: a pull that arrives late, or is sent again, never drops a copy sent after
    it, nor a newer profile with that name. One with no batch (a FAFO before 1.9.171) drops by time, at the time it first came
    (its event's: one sent again after a failed post keeps it). Each pull's event is written once (`pull:` + its batch id),
    so one sent again isn't counted twice. Approvals, pulls and backfills are `master_events`, whose latest (but `heard`) is `changedAt`.
  - **Backfills:** `GET /master/backfill?v=` (any license; `v` the vault's id) answers `{on, pub, keyId, have, sig}` (`have`:
    its approved batches the list serves); `POST
    /master/backfill {pub, sig, sealed, slots, v}` keeps a buyer's FAFO's approved Costco slots from before as one row per vault
    (`bf:<key hash>:<v>`, so a license's vaults that don't sync each keep theirs; the 4 whose vault asked last, `seen_at`,
    moved on by a GET at most hourly; one not seen for 14 days goes, `masterDropStale`, as a change when it had slots), replaced as they change
    (`same` when the sig is), 40 a day (429), 409 for another key or when off, 413 past 1.9 MB, 400 for a code, sig or `v` that
    isn't one. Named as its batches are (a key made by hand by the name it last sent slots under). An empty one where the
    vault had none is `heard`, which doesn't move `changedAt` (every buyer's FAFO sends one, and the same list would post
    again). The feed gives each backfill its buyer's Costco slot limit (`max`).
  - **The owner's FAFO** (`ownerHash`; 401, 403 otherwise): `GET /master/status` (`{on, off, pub, keyId, since, now, changedAt,
    postedUpTo, postedAt, postedSlots, postedBuyers, items, buyers, waiting}`; `waiting` names buyers with approved Costco
    batches from before `since` whose FAFO hasn't sent a backfill for the current key, `masterWaiting`; `since` starts again
    when the owner confirms another key, `since_pub`, and when it's turned on again after off; `waiting` reads every batch's
    review, so it's there only with `?w=1`, which the owner's FAFO sends while Settings shows or every 10 minutes; each status
    also catches up decisions `masterDecided` couldn't write, `masterCatchUp`, from the rows still waiting, the partial index
    `master_items_pending`, each review by its id), `GET /master/feed` (the items for the
    current key, approved or backfills, the pulls, and `snap`, the last list's record below), `POST /master/post {files, upTo, slots,
    buyers, force, snap, chg}` (only the `MASTER_FILES` names — Hayha first, then Stellar, then the changes group, from 1.9.175; 3 MB each; claims `posted_upto` in one statement first, so two devices post once, and gives the claim
    back to the last post that went, `posted_ok`, when Discord refuses: 502; "📋 **Master list** · **N approved slots** from **B buyers**", then Costco N, "Since the
    last list:" from the events, "Changes for your bots: N pulled (take out), M new (add), in master-costco-changes.txt." (or "no list
    before this one to compare with, so all N profiles are new", or "No changes for your bots since the last list") from `chg`
    `{out, add, left, first, bad}` when page 1.9.171 sends it ("; N slots left the list without a pull (leave them in)", and "the
    last list's record couldn't be opened, so all N profiles are listed as new" for `bad`), "Still waiting on …", and what the files are, posted in a fixed order) and `POST
    /master/on {on}` (off deletes every row of `master_items` and the last list's record).
  - **The changes since the last list** (the owner, 2026-12-13: "Create a separate list indicating which profile has been
    pulled/submit by buyer so I can manually take it out from the bot", in Discord and FAFO): a sixth file,
    `master-costco-changes.txt`, made in the owner's FAFO (below). To compare, the FAFO sends with each post the list's record,
    `snap` (a PVSUB1 code for the owner's key, 1.9 MB at most), which the worker keeps in `master_state` (`posted_snap`, with
    `posted_snap_pub`) only with a post that went, only while `posted_ok` is that post's (one statement after it in the batch),
    so an older list posted later never replaces the newest's, only while the list isn't off and hasn't started again since the
    post read it (`since`: a post that finishes after Turn off, or off and on, writes none back), and only for the key confirmed now (the post's `pub`: a record sealed for a key replaced meanwhile
    isn't kept). A post with the counts and no record (a list whose record is over 1.9 MB) forgets the last one, so the next
    isn't compared with one from before it; an older page's post (no counts) leaves it. `masterState` never reads it (every
    status would), only the feed does, and serves it for the current key only.
  - `e2e.mjs`'s master list section (with its own key, whose private half it holds to open what's kept): who can read it, a
    batch kept sealed and opened, approved, declined, a Target batch not kept, an approval or decline before the batch is kept
    (its post held), a decision caught up, `have` only approved, a pull's hash, one sent again after a failed post (by batch,
    and with no batch keeping its first time), a renamed slot's two names with its batch, backfills
    (vaults, the 4 kept, heard, 413, a vault not seen for 14 days), the waiting buyers, two posts at once posting once, the message and files, a refused post, the
    changes file and the record (a bad one 400, none kept by a refused post, the newest list's kept over an older one posted
    later, another key's not kept, one too big forgetting the last, the first list's, no changes', an unopened record's and the
    left slots' lines, none from an older page, never in a status), off and on (starting again, the
    record gone), and a new key (starting again, its record not served).
  Since 2026-12-14 (the owner: "Create a master list for Pokémon center and target"; their choices: "For now just stellar and
  Valor", a slot on Use Assigned Account with "The one they have now", and "A post per store"; shown mockups, "Yes") the worker
  keeps **Target's and Pokémon Center's** lists too, each its own (page 1.9.173 below). Costco's keys, kinds, hashes and message
  are as they were, so pages 1.9.171 and 1.9.172 keep working:
  - **Stores** (`MASTER_LIST_STORES`: costco, target, pokemoncenter; `masterStoreOf(key, name)`). Costco's state keys and event
    kinds keep their names; the others' carry the store (`masterK`: `posted_upto:target`…; `masterKind`: `approve:target`,
    `pull:target`, `backfill:target`, `reassign:target`; `masterKindsSql`). `since_stores` in `master_state` marks when their
    lists began (set with `since`, and when missing).
  - **Kept:** `masterKeepBatch` keeps each Costco, Target and Pokémon Center group of a batch, with Target's and Pokémon Center's
    inbox access file (`imap`) and which rows were on Use Assigned Account (`asg`, [first row, how many], from `assignAccounts`'
    `f.masterAsg`: the rows after those with a store login), and each store's count in D1 `master_item_stores` (new: `id`,
    `store`, `slots`) in the same batch. Each approval writes an event per store (`masterApproveEvents`: `approve:<store>:<id>`,
    or `approve:<id>` for an item with no store rows, as before), from `masterDecided` and `masterCatchUp` too.
  - **Pulls** (`masterPulled`): each store's own event, and a Target or Pokémon Center slot's hash is of the license's first 16
    hex, the store and the name (`masterPullHash(hash, profile, store)`; Costco's as before).
  - **Status** adds `stores: {costco, target, pokemoncenter: {changedAt, postedUpTo, postedAt, postedSlots, postedBuyers}}`
    (Costco's still at the top) and, with `?w=1`, `waitingBy` (`masterWaiting(env, store, …)`, each list's own: Target's or
    Pokémon Center's names buyers with that store's approved batches from before `since_stores`, by that store's own part of
    the review's stores line, never a note like "reused from Target", and no backfill with that store's row; a failure there
    never fails a post, as its claim is already taken); `waiting` stays Costco's alone, as pages 1.9.171 and 1.9.172 show it, and each store's post names its own.
  - **Feed** `?store=` (400 for another; none is Costco's): only the items with slots at that store (one with no store rows is
    Costco's), that store's `changedAt` and record (`posted_snap:<store>`), each backfill's `max` at that store and `maxs`
    (every store's), and for Target and Pokémon Center `assigned` [{bid, p, e, pw}]: the account each slot on Use Assigned
    Account has now, from `accounts` at that store (given and sent, by profile, the newest last; `pw` only at Target), so a
    Reassign shows in the next list. A Reassign writes `reassign:<store>` events (`masterReassigned`, from `do-reassign`), so
    the lists post again; Give it back and Edit don't.
  - **Post** takes `store` (`MASTER_STORE_FILES`: Target's `master-target-profile-stellar.json`, `-profile-valor.json`,
    `-accounts-stellar.csv`, `-imap-stellar.csv` and `-changes.txt`; Pokémon Center's profile Stellar and Valor and changes;
    Costco's as before, reordered Hayha-first with two changes-only profile files from 1.9.175): its own claim, record and message, "📋 **Target master list** · **N approved slots** from **B
    buyers**", with that store's events ("reassigned" too) and its changes file.
  - **Backfills** take `stores: {costco, target, pokemoncenter}` (whole numbers that add up to `slots`, else 400; GET answers
    `stores: true` for page 1.9.173 to send them, and `haveBy`, the batches each store's list has: a batch kept before 2026-12-14
    has no store rows and only its Costco slots kept, so it's in Costco's alone and its other stores' slots go as from before)
    and `sigs` (each store's slots' signature, kept in the row's `sig`), and write each store's row and an event
    (`backfill:<store>`) only for a store whose signature or count changed (with no signature before, any with slots now or
    before). The 40 a day count requests (distinct times), not events; one with no `stores` (a page before 1.9.173) for a vault whose row has store rows answers `{ok, same}` and changes
    nothing, so an older device can't take a newer one's Target slots away. A backfill that goes (`masterDropStale`) writes each
    store's event (`masterGoneEvents`). Off deletes `master_item_stores` and every `posted_snap%`.
  - `e2e.mjs`: a Target and Pokémon Center batch kept with its counts, `asg`, inbox access and logins; approved as their change,
    not Costco's; each store's feed and `assigned`; a Target pull's hash; Target's post (files, message, claim, record, already)
    and Pokémon Center's; a Reassign's event and the new account in the feed; a backfill's counts (400s, the store rows, the
    feeds) and an older page's not replacing it.
  On 2026-11-19 the owner also asked for a master list of every buyer's Costco accounts, new and old, in Hayha's account
  export (`imapUsername, imapPassword, imapProvider, username, password, groupId, id, site, status, cookies`), with each Costco
  batch; it needs this worker to keep every account's password and app password, which the owner declined ("Only the rename
  for now"), so it isn't built. Never put the owner's export, which has a real account's passwords and cookies, in this repo.
  Since 2026-11-13 (the owner: "What method can buyer input their imap so it can be sent to my private discord?", then
  "during submission only", "email - apppassword format" and "same where all the slots go") each store's slots on the
  buyer's own accounts also bring their **inbox access**: page 1.9.147+ sends a file of kind `imap` per store
  (`{store, storeKey, kind:"imap", text}`), one `email:app password` line per inbox (never for Use Assigned Account), which
  the worker posts as `<buyer>-<store>-imap.txt`, through the same `POST /submissions` and `DISCORD_WEBHOOK_URL` as the
  slots, right after the store's logins file, or its Shikari CSV when there's none (Pokémon Center gets one too; Costco none
  since 2026-11-19, below), before its SKU files, counted in Discord's 10 a message and in the batch's `bytes`. The worker places it there whatever order it's
  sent in, and refuses the batch (400 `files`) for one with no profiles file of its store (by `store` and `storeKey`), a
  second for a store, a line that isn't an email-shaped address (254 characters at most), a colon and a password with
  something but spaces in it (200 at most) (`imapLineOk`, `imapOk`; line breaks at the end are fine), or more lines than
  the store's slots. That's read in steps that each go over the text once, its length checked before it's split and each
  line's before it's read, never with a regex that backtracks: the first version's `/(\r?\n)+$/` and one regex for a line
  took 13 seconds over 160 KB of line breaks then a letter, from any license, as a refused batch isn't counted (the
  review's repro; `e2e.mjs` sends such texts and wants 400 within 3 seconds). A batch takes 80 files now
  (`SUBMISSION_MAX_FILES`, four a store; 60 before). The message's description adds ", and the inbox access for its slots
  on the buyer's own accounts (email:app password, .txt)" when one went. Nothing of it is kept (no table gains it), and
  it's never in a message's text, a pull alert or the review page. Older pages send none, and nothing changes for them.
  Since 2026-11-19 (the owner, with a screenshot of a Costco batch's `<buyer>-costco-logins.txt` in Discord: "change
  costco-logins to email:::password:::imapemail:::apppassword format"; asked, they chose to drop Costco's `-imap.txt`)
  **Costco's logins carry their inbox access** (`costcoLogins`, for a logins file `isCostcoFile` says is Costco's, so a store
  typed "Costco Wholesale" keeps email:password and its imap file): a line per slot with a store login, in the same order as
  before, `<login email>:::<password>:::<inbox email>:::<app password>`, the last two empty (`…::::::`) for a slot with none.
  - **Page 1.9.159+** writes the lines itself (`{store, kind:"logins", fmt:"imap4", text}`; the worker keeps `fmt` only on a
    logins file) and sends Costco no imap file. They go as sent, but for a line without `:::` (as `assignAccounts` adds,
    email:password), which is written as an older page's.
  - **An older page's** email:password lines are written so: the email before the first colon, the password the rest (a line
    with no colon is `<line>:::::::::`), and the inbox the first line of the store's imap file (1.9.147–1.9.158; the store's
    group is the profiles file before the logins, else the first of that name) whose email has the login's mailbox
    (`mailboxKey`, as the page's: lower case, the +tag off, at Gmail the dots off, googlemail.com as gmail.com), split at its
    first colon, else none (a page before 1.9.147 sends no imap file, so every line's are empty).
  - The file's own line breaks stay (CRLF from pages). It's read once with `indexOf`, never a regex that backtracks, and only
    the first `SLOT_MAX` (500) lines with something on them are rewritten, the rest posted as they came, so a text of many
    short lines can't grow to many times its size (a store has no more slots than that).
  - Costco's imap file, from any page, is never posted (`postedFile`, which also leaves out Pokémon Center's logins file), nor
    counted in the batch's `bytes` or among Discord's 10 a message, and it's still checked as before (a bad one is still 400
    `files`). The `bytes` count Costco's logins file as it's posted.
  - The message's line (`loginsLine`) says "with its logins (email:password, .txt; Costco's as email:::password:::imap
    email:::app password) in the same order", with only Costco's logins "with its logins (email:::password:::imap email:::app
    password, .txt) in the same order" (" (none for Pokémon Center)" after either, as before), and names the inbox access only
    when a store's `-imap.txt` goes. A batch without Costco reads as before.
  - Target's and Pokémon Center's files are as they were. A Costco password with `:::` in it isn't escaped.
  - `assignAccounts` takes the line breaks off the end of a store's logins file before adding its accounts' lines with
    `trimLineBreaks`, one pass from the end. Its `/[\r\n]+$/` backtracked (an older bug: a Target logins file of 300,000
    line breaks then a letter, with a slot on Use Assigned Account, took tens of seconds from any license, as a logins
    file isn't checked; the review of 1.9.159), and `e2e.mjs` sends that and wants the batch within 3 seconds.
  - `e2e.mjs` (with its own license, `cora`): an older page's lines with and without an imap file (the same address, a +tag,
    Gmail's dots, googlemail.com and capitals, a colon in a password, two logins on one inbox, no match, dots outside Gmail,
    LF breaks), 1.9.159's byte for byte, Pokémon Center and Costco Wholesale beside it, 10 files to a message and the bytes,
    long hostile texts answered within 3 seconds (200 for a logins file, 400 for an imap file), and bad Costco imap files
    still refused.
  Since 2026-10-06 (the owner's requests) the owner approves or declines each batch: its message (the first, when there
  are several) ends with **Pending your approval · Approve or decline**, a link to `/submissions/review/:id?t=…` (D1
  `submission_reviews`, kept 90 days; its own table, since `db:init` can't add columns). Approve edits the message to
  **✅ Approved** with the time; Decline asks once more (`decline-ask`, with Keep it waiting), then edits it to
  **⛔ Declined** and puts the accounts given to that batch's slots back on the list (`freeBatch`, which drops the batch's
  reuses and frees its other accounts), except, since 2026-10-07 (the owner's request), a Target account the same
  profile's Pokémon Center slot in another batch still uses: it stays held, parked (its `batch` becomes `parked:` + the
  declined batch, so it doesn't depend on `submission_reviews`, which is purged after 90 days), until no such slot is left
  (`sweepParked`, run by `freeBatch`, `freeAccounts`, both `/admin/accounts/free` and `/remove`, and See my list's Remove (1.9.102 below); `declineEffect` gives
  the page's counts), so the list can't give it to a second buyer, and the declined Target slot sent again gets it back.
  A slot sent again takes its account to the new batch before posting and back if nothing posted (`takeAccount`,
  `undoMoves`, also when assigning throws), so a decline meanwhile can't free it, and `freeAccounts` drops the reuses of a
  Target account it frees. A reuse is only written while its Target account is still that buyer's, and reuses the worker
  before 2026-10-07 left in declined batches (a slot sent again may still use one) count as in use until freed by hand.
  Either decision is final. `/submissions` answers `review: "pending"`, and app 1.9.91+ keeps
  the batch id on each slot it sent that way (`S.subs[key].batch`), shows **Pending approval** until
  `GET /submissions/status?ids=` (license Bearer, that license's batches only) says approved, then **Success** (`okAt`)
  with a message (`refreshApprovals`: about every 30 seconds with Submit in front, otherwise every 5 minutes); 1.9.92+
  also shows **Declined** (`declinedAt`). 1.9.91 keeps a declined batch at Pending approval. Slots sent before, through a
  worker that doesn't answer `review`, or as a code show Submitted as before; from 1.9.98 those an older app sent through
  the worker after approvals began (it kept no batch id) find their batch with `GET /submissions/batches` (1.9.98 below).
  The owner opened slot CSVs in Excel, which shows a 16-digit card number as 5.55556E+15 (keeping only 15
  digits) and drops leading zeros. So since 2026-10-02 the worker writes a posted slots CSV's phone, card
  number, expiry month, CVV and zip code cells as `="…"` Excel text (`excelSafe`), and does the same
  to any cell that starts with `= + - @`, so nothing a buyer typed runs as a formula. Since 2026-10-06 that's
  only 1.9.52's single CSV: each store's Shikari CSV (2026-10-09) has plain values for the bot, so it's for loading
  into Shikari, not for saving from Excel. Orbit's CSV import reads `="…"` cells as their text from 1.9.68
  (`xlUnwrap` in `parseCSV`).
  How each store on a profile checks out (`stores[].mode`, from 1.9.57): Pokémon Center on the
  buyer's own email, as a guest with no login (`"email"`; from 1.9.62 nothing asks for or shows whether it's
  verified, and `verified` is only kept for older data); every other store on a store login (`"login"`);
  and any store on **Use Assigned Account** (`"seller"`, Pokémon Center too from 1.9.67, where the
  editor then shows no checkout email): the buyer adds no login or email and the owner provides one
  of their own accounts.
  (1.9.53 had that mode as "Assign me an account" beside the other two; 1.9.54 removed it; 1.9.57
  put it in place of "Verified email only". Pages move older data onto these in `fixMode`.)
  From 1.9.66 the profile's email follows its stores: a profile whose stores are all on Use Assigned
  Account has none (the editor hides the field and saves it blank), and one on a store login has to
  use that login's email (one of them, if its logins use different emails; picking a login fills it
  in, and the error offers each as a button). Each slot's `email` column is the account it checks
  out with: its store login's, blank on Use Assigned Account until `/submissions` puts the assigned
  account's there (blank for one still waiting), or Pokémon Center's checkout email.
  `stores[].seller` counts those slots on the Discord line, and importing a submission brings them
  in as a store login with none linked (at Pokémon Center, on an empty checkout email for the owner
  to fill in). From 1.9.58 the owner's own accounts go to them on the
  worker: the owner sends accounts from Settings → Accounts to assign (`POST /accounts/offer`; from
  1.9.67 Pokémon Center too, an email and its inbox's password) and
  adds them from the review link (`/accounts/review/:id`, D1 `accounts`). Each profiles file carries
  `storeKey` and `assigned` (how many of its rows, right after the ones with a login, are on Use
  Assigned Account), and `/submissions` gives each such row a random free account: its email in the
  row's `email` column (and on both addresses of its AYCD profile) and `email:password` on the matching
  line of the logins file. Buyers never
  see them; each account goes to one slot (since 2026-10-13, one profile's slots at both stores, below); a license gets as many in all as its slot limit (`accountLimit`, from 2026-10-12,
  the owner's request: they'd approved a buyer 50 slots, whose accounts stopped at the fixed `ASSIGNED_LIMIT` of 20;
  20 since 2026-10-07, 10 before; `ASSIGNED_LIMIT` is now only the default if set, else `DEFAULT_SLOT_LIMIT`; since each store
  has its own slot limit, 2026-11-18, it's the Target and Pokémon Center limits together, the owner's choice, as Costco never
  uses an assigned account, and while both are the default it's `ASSIGNED_LIMIT` if set, else `DEFAULT_SLOT_LIMIT` at each of
  the two, 40); an account picked for a batch that never reached the channel goes back. Rows left without one come last, and
  since 2026-10-07 the store line says why ("N need an account: this license is at its limit of N", or "your list has
  none"; the owner couldn't tell what happened to a batch's Target logins). Also since 2026-10-07 (the owner's request)
  a profile sent again whose slot isn't out any more gets back the account it had, while it's still that license's,
  rather than a new one: app 1.9.99+ sends which of its slots are still out on each store (`active`: {storeKey:
  [profile names]}), and `assignAccounts` moves the account into the new batch (`takeAccount`; `undoMoves` if nothing
  posts), counted on the line as "N they had before". Pulls don't free an account; older apps get new ones as before.
  Since 2026-10-06 (the owner's request) a Pokémon Center row whose profile (by name, same license) already has a
  Target account, in that batch or one sent before, gets that account again (`reuseAccount`, `REUSE_FROM`): kept as a
  Pokémon Center row with `offer_id` `reuse:target`, which `freeAccounts` deletes where others are freed and
  `OWN_ACCOUNT` leaves out of stock counts and the limit; an offered account with that email takes it over. If the
  email is on the Pokémon Center list too, that account is used (with its password) unless another license has it.
  Since 2026-10-13 (the owner's request, with a screenshot of See my list: "Make this a master list for both target and
  pokemon center, not just Target or Pokemon Center"; they chose one buyer per account) Target and Pokémon Center share
  **one list**: its accounts are rows with store `*` (`MASTER`, `MASTER_STORES`, `listStoreOf`), and offers and Add for
  either store go on it (`addToList`, which also drops a free row with that email from those stores' own lists; an email
  already there keeps its first password). One goes to a buyer's profile (the `*` row holds the license, the profile, the
  batch it was first given in and `sent_at`), and each of that profile's slots that uses it, at either store, has a row of
  its own at its store with `offer_id` `reuse:*` (`USE`: a reuse, so `freeAccounts` drops it with the list's row, and it
  never counts toward the limit or stock), which pulls, order alerts, declines and slots sent again go by. A slot whose
  profile has one gets it (`listAccount`: "reused from Target" or "from Pokémon Center", or its own row moved from the
  batch it was in, "they had before", whatever `active` says); otherwise `claimListAccount` gives it a free one, never an
  email that's a buyer's anywhere (the stores' own lists' picker checks that too now). It goes back once no slot's row of it
  is left (`sweepParked`, for one that was sent; one that wasn't, as a stale pick or by `settleAccounts`), when the owner
  gives it back, or when it's freed by email (`/admin/accounts/free` with a store drops only that slot's row). Declining
  keeps it while the buyer's slot at the other store, in another batch, uses it (`declineEffect`'s `listKept` and
  `listBack`; the old parking rule only looks at the stores' own rows, `OWN_ACCOUNT`). The limit counts it once. The
  channel's stock messages for it name no store, and See my list shows it once, with a line for each slot that uses it
  (`statusCell`: "Given to license …XXXX, Profile:", then "Target, sent …"; a slot's row is edited on the list's), and its Add has
  no store to pick unless a store's own list is on the page. Other stores keep lists of their own, and the stores' own rows
  from before (`REUSE_FROM`, parked accounts) work as they did. FAFO's Send accounts (1.9.112) still asks for a store:
  Target or Pokémon Center both go on the one list.
  From 1.9.90 the owner can take accounts off the list from FAFO (Settings → Accounts to assign → Remove accounts,
  `openRemoveAccounts`): `POST /accounts/remove {emails, name}` posts the count and a review link (never the emails,
  D1 `account_removals`), and `/accounts/removal/:id` shows where each email is and removes it from every store's
  list (given ones too) or keeps them; asks expire like offers.
  From 1.9.102 the owner can see and edit the list from FAFO (Settings → Accounts to assign → See my list,
  `askAccountList`): `POST /accounts/list {name}` posts a link to the channel (D1 `account_lists`, 10 a day per license),
  and `/accounts/list/:id?t=…` shows each store's accounts as they are when opened (Free, Given to which license and
  profile, Held for a Pokémon Center slot, or Reused from Target), never a password, for 24 hours. Views answer GET,
  changes only POST: Edit sets a new password (a reuse of it gets it too) or, while it's free, a new email; Give it back
  frees a given one (`freeAccounts`, as `/admin/accounts/free`); Remove asks first, then takes it off every store's list,
  as Remove accounts does; Add puts pasted `email:password` lines on a store's list at once (`parseListLines`, offer_id
  `list:<id>`), as the offers' review link adds them, keeping the password of one already there. Since 2026-10-09 (the
  owner's request: "enable bulk edit to delete or copy quicker") each account has a tick (`pick`, `store email`, split at
  the last space since a typed store's key can have spaces or a `|`; Shift+click for a run, a store's box, Tick all;
  `LIST_SCRIPT`), and the bar copies the ticked accounts' emails, or email:password (fetched by POST `action=copy`, JSON
  with no CORS, never in the page), CRLF in the order shown, or removes them (`ask-many`, then `remove` with several
  `email`s), up to `LIST_PICK_MAX` (5000) at once, saying how many past that it left out. Its search box (the owner's
  request) shows the rows with every word typed in their `data-q` (email, store and `statusText`, lowercase without
  accents: `searchText`), kept per tab in sessionStorage (`?q=` sets it once, then leaves the address); Tick all, a store's
  box and Shift+click then tick only the rows shown.
  Since 2026-10-14 (the owner's request: "a way for me to reassign a buyer's assigned account in case there's something
  wrong with the original account") an account of the one list that a buyer has can be **reassigned**: its Reassign button
  (on the list, `Reassign…` on its Edit page, or the bar's for the ticked, up to `LIST_REASSIGN_MAX` (100) at once) asks
  (`action=reassign`, `reassignView`) which account each one's slots get instead: a free one from the list, picked at random,
  or the ones typed (`reassignLines`: the email of a free one on the list, or `email:password`, put on it with `addToList`;
  one there already keeps its password, and the page says so), and whether the old one comes off the list (to start) or
  goes back free. `do-reassign` (POST) runs `swapAccount` for each, one D1 batch: the new `*` row takes over the old one's
  license, profile, batch, `store_name` and `sent_at`, its slots' rows (`USE`) take its email, email_norm and password in
  the batches they're in, and `assigned_at` becomes now on both (order alerts drop orders from before the day before, so
  one placed on the new account for someone else never reaches this buyer); the old `*` row is deleted or freed, and a
random pick never takes one of the same reassign's old accounts (`skip`), so one put back free can't go to the next buyer
(the page then says the only free ones left are those). D1's `accounts_email` index (2026-10-14) keeps lookups by email
alone (every store's rows of one account) from reading the whole table. Only
  while the old one is still that buyer's for that profile, it and its slots' rows were sent, and no batch of that license
  is being sent (a `submissions` row with no `webhook_message_id`, newer than `BATCH_SENDING_MS`, 10 minutes: a batch reads
  its accounts before it posts, and a failed post undoes its moves before that row goes); the new one has no row at any other store, so its slots' rows can take its email. Then
  the list says what changed with the new accounts ticked (`tick=` params, `checked` in the page) for Copy email:password,
  and the channel gets "🔁 Reassigned N accounts" with old → new, never a password: what was posted keeps the old
  email, so the owner changes it in their bot. Pulls, declines, slots sent again (`listAccount`) and order alerts then go
  by the new one.
  Since 2026-10-23 (the owner's request: three inboxes for the list, the current accounts under the first, which buyers'
  slots alone take from, and two others whose accounts only the owner gets; their answers: those go "Only to my own FAFO's
  slots", and the owner's own batches take "My inboxes first, then" the first) the one list has **inboxes**: a label for the
  mailbox an account's email goes to (the accounts are aliases forwarding to one; nothing signs in to it), D1
  `account_inboxes` (`name`, unique `name_norm`, `mine`) and `account_inbox_of` (`email_norm` → `inbox_id`), new tables
  since `db:init` can't add columns. An inbox is For buyers (`mine` 0) or Only mine (1); an account in none (or in one that's
  gone) counts as For buyers, so nothing changed until the owner made inboxes. The owner is `currentAlertSender`'s license
  (`ownerHash`, read once per batch), as for premium and billing: `claimListAccount` gives a buyer's slot no account in an
  Only mine inbox (`IN_MINE`) and the owner's those first, then a For buyers one (`listAccount`, an account the profile has,
  is unchanged); a buyer's slot left without one while only Only mine ones are free says "your list has none for buyers,
  only in your Only mine inboxes" (`why` "mine"), and a store's own row from before (Target's or Pokémon Center's) whose
  email is in an Only mine inbox doesn't go to a buyer's slot either. Reassign follows it (`swapAccount`'s `owner`, `freeForReassign(buyers)`,
  `noneMine`; per kind of license, so the owner's can still get one once buyers' run out), a typed account in an Only mine
  inbox is refused for a buyer's, and a new one typed goes in the inbox of the one it replaces (in none if that's Only mine
  and a buyer's). `stockCheck` for the one list counts only accounts buyers can get. See my list has an **Inboxes** panel
  (each one's kind and counts, `listInboxes`; its one Edit… opens its page, `inboxPage`, to rename it, switch it, which the
  page explains first either way (how many free accounts buyers gain, or lose and have left, and that buyers keep the ones
  they have), or delete it, refused while an account of the list is in it; New inbox, whose "Put the N accounts that have no
  inbox in it" starts ticked for the first one and unticks when Only mine is picked), the
  one list's accounts in a section per inbox (the tag, "N free of M", a box that ticks that section: `LIST_SCRIPT` goes by
  the box's section now) then No inbox, the inbox's name and kind in `data-q`, **Move to inbox…** in the bar and on an
  account's Edit page (`move-inbox`, `moveToInbox`; who has one doesn't change, and the page says how many moved are given,
  and that a buyer keeps one moved into an Only mine inbox until it's given back), and an inbox select Add requires (the
  page comes back with what was typed when none is picked, `keepAdd`); an offer's review link asks the same. Selects name an
  inbox's kind first ("Only mine · …"), so a narrow one never cuts it off. Accounts added go in it in the same D1 batch (a
  transaction) as they go on the list (`addToList`'s `inbox`, or `inbox` on a row for a reassign's typed ones), never after,
  so a buyer's batch can't take one meant for an Only mine inbox in between (the review reproduced that; a test makes the
  inbox write fail with a trigger in the local database), and none is added if the inbox was deleted meanwhile (`gone`: the
  page says so and an offer stays waiting; a store's own row with the email goes only once the one list has it): one already in another inbox stays (never moved out of an Only mine one by adding it
  again), one in none goes in. Rows of accounts that leave the list go (`sweepInboxes`, `addToList` for an email coming
  back, `swapAccount`), and an email edit takes its row along in the same batch. With Only mine inboxes, the list's and the
  offer page's counts say how many free ones buyers can get ("(N for buyers)", as `stockCheck` counts). With no inboxes the
  page is as before but for the panel.
  `/admin/accounts` lists `inboxes`. Other stores' own lists have none.
  Also since 2026-10-23 (the owner's request, with a screenshot of Reassign's "Take it off my list: something's wrong with
  it": "For accounts that doesn't work, make 2 lists. One for Account disabled and another list for need to generate")
  accounts of the one list that don't work can be **set aside** on **Account disabled** or **Need to generate** (D1
  `accounts_aside`: email, password, `list`, the inbox it was in, whose it was, `set_at`; a new table): off the list, so no
  slot ever gets one, and an email is there or on the list, never both. Reassign asks what happens to the old account,
  with no default (`old`: `disabled`, `generate`, `free` or `remove`; `swapAccount` sets it aside in the same batch), and on
  See my list a free one goes there from its Edit page ("Doesn't work?") or the bar's **Not working…** (`action=aside`,
  `setAside`, one transaction per account; a buyer's stays: Reassign is for those), which also moves ones set aside between
  the two lists or puts them **Back on my list**, free, in the inbox each was in (No inbox if that's gone), through
  `addToList`. Adding an email set aside again (Add, an offer, a reassign's typed `email:password`) brings it back the same
  way, with the password typed (`back`): Need to generate's flow is Copy email:password, generate the accounts again, paste
  them in Add. Each list is a section after the rest ("Not given out", ticks `aside:<list> email`), searchable, with Back on
  my list and Remove; Copy, Remove (and FAFO's Remove accounts review) take them, Reassign and Move to inbox leave them.
  `/admin/accounts` counts them (`aside`). Every way an account reaches a slot (`claimListAccount`, a store's own row from
  before, Reassign's pick) skips an email that's set aside; an Edit can't rename another account to one; Back on my list
  goes on only while the account is still set aside as it was read (`asideAt`: one removed meanwhile stays removed); an
  inbox one set aside was in can't be deleted (it would come back For buyers); and only `disabled` and `generate` are
  lists (`isAside`, own keys: a typed `toString` is no list).
  The channel is told once when a store's list is down to `ACCOUNTS_LOW_AT` (15) free accounts and
  once when it runs out (D1 `account_stock`); adding or freeing accounts arms it again.
  Never put the accounts or their password in this repo or a page: it's public.
  From 1.9.69 buyers hear about orders placed on the accounts they were given (Settings → Order
  alerts for buyers). The owner's Orbit asks to send them (`POST /alerts/sender`), and the owner
  allows that license from the review link (`/alerts/review/:id`, D1 `alert_senders`). One license
  sends at a time; allowing another replaces it. After each email sync it sends the orders it found
  on accounts given out (`GET /alerts/accounts`). An order is matched by `sentTo` (the address the
  store's email went to, kept on orders from 1.9.69) or its inbox, and must be at that account's store.
  It goes as `POST /alerts {events:[{account, store, storeName, orderNo, item, qty, total, stage, at}]}`,
  each step (placed, shipped, arriving, delivered, canceled) once per order (`o.buyerTold`). The worker
  routes each event to the license holding that account, and drops an order dated more than a day
  before the account was given out. From page 1.9.168 the owner's FAFO sends none for a Target drawing win's purchase (`o.raffle`,
  the page section's 1.9.168 below; one whose alert went before it was marked goes on as any order), and a new Target order waits
  for its mailbox's drawing check before it goes (`raffleHeld`). It keeps the alert 60 days without the account (D1 `alerts`), and
  posts it to the buyer's own Discord webhook if they set one (`PUT /alerts/webhook`, D1
  `alert_webhooks`; Discord's URLs only, and a test post first). The buyer's Orbit checks
  `GET /alerts?since=` every 5 minutes (cursor `settings.sellerSince`; the web version too from 1.9.115, below). It adds each alert as an order
  with id `sa-<oid>`, `fromSeller` and `profile`, moves it along, and notifies (`sendAlert`).
  A deleted one stays deleted: from 1.9.69 the order editor's Delete also records `deletedOrders`.
  Since 2026-12-07 (the owner: "Add feature to where all Buyer's can see tracking number if they got a checkout or if I send it
  to them"; Send to buyer, below, already sent them) **order alerts carry the order's tracking numbers**: page 1.9.164's events
  add `tracking` ([{number, carrier}], cleaned by `shareTracking` as Send to buyer's: numbers only, known carriers else `other`,
  five at most), which POST /alerts keeps with the order's details in `alert_details` for the buyer holding that account, as
  Send to buyer does. Only the tracking: a row it makes has an empty ship-to, address and dates (`{}`), and one Send to buyer
  made keeps its own. It's written in one D1 batch with the step, so no step reaches the buyer without it, and when it changed
  the order's update row moves on too, so a buyer who has the step reads it. An event with `trackOnly` (only its numbers
  changed) writes no step, so nothing is posted to the buyer's own Discord webhook, billed or canceled, and a step whose row was
  cleared after 60 days is never written again. An event without `tracking` (a page before 1.9.164, or one whose copy is
  behind, below) changes no details. POST /alerts purges `alert_details` 60 days after a row was last written, as Send to buyer
  does (until then only Send to buyer wrote, and purged, it). GET /alerts gives such a row (empty ship-to and address, dates
  `{}`: one Send to buyer never wrote, as it always has a placed date) only to a page that asks with `trk=1` (1.9.164+), as
  `tracking` alone: a page before reads an empty ship-to as one the seller cleared, so a row POST /alerts made after Send to
  buyer's was purged would clear what it showed (the review of 1.9.164). Those pages still read the rows and move the
  buyer's synced cursors past them, so a 1.9.164 page also asks from a cursor of its own (`sellerTrkSince`, page section
  below). A row Send to buyer wrote goes to every page as before. The buyer's Discord posts carry no tracking, as before. The review page
  (`/alerts/review/:id`) says the alerts carry the tracking numbers.
  Since 2026-12-07 (the owner: "make a new tab before 'settings' labeled Target Raffle… check what emails in each inbox won the
  raffle from Target", then "Can you add a webhook function in Target Raffle that also send winnings to a discord server using
  API link?", "Everyone sets their own", "Product, deadline, email") the worker posts **Target drawing wins** to each license's
  own Discord webhook (page 1.9.167, desktop 16). Until 2026-12-08 it also passed a win on an account the owner gave a buyer on
  to that buyer's FAFO, with the product and the deadline only; then the owner, with screenshots of wins marked "Passed on to the
  buyer who has it": "Keep Target Raffle separate from buyer's link accounts", and asked, took back the 18 wins already passed
  on (to 2 buyers; neither had a webhook, so none reached their Discord). Since then **no win goes to a buyer** (page 1.9.168):
  - **`POST /raffles`** (the alert sender only, from pages 1.9.167; 1 to 200 wins, the body at most 300,000 characters, read with
    a cap; 401, 403, 400 and 413 as before) answers each win `kept` (`{ok, kept, res, to}`, `to` all null), which such a page
    stores in `raffleTold` and never sends again, nor shows as passed on, and writes and posts nothing.
  - **`GET /raffles?since=`** (any license; 503 while GitHub's list can't be read) answers `{wins:[], now}`: none, for a buyer's
    page 1.9.167.
  - D1 `raffle_wins` (the wins kept for buyers until then) is written by nothing, and `rafflePurge` (at most hourly, on POST and
    GET /raffles, /raffles/mine and the webhook test; `RAFFLE_PURGE_MS` is for `e2e.mjs`, which checks `wrangler.toml` doesn't
    set it) deletes every row it still has, whatever its age. `raffleLeaks` (a product that carried the account), `raffleWid`,
    `raffleOut` and the posts to a buyer's webhook as a win was kept are gone.
  - **`GET`/`PUT /raffles/webhook`** (each license's own: Discord's links only, a test post first, one change per 5 seconds,
    `masked` never the link), **`POST /raffles/webhook/test`** (a sample post to the link given or the saved one, 10 a UTC day,
    D1 `raffle_tests`), **`POST /raffles/mine {wins, passed}`** (50 of each: a license's own open wins, with their account; a page
    1.9.167's `passed` ids of the wins passed on to it, each `unknown`, or `bad` when not an id), each own win posted once as an
    embed "🎉 Target drawing won" with Product, Won by (the account) and Buy by (the deadline in its zone, and Discord's
    countdown); a win is open while its deadline is ahead, or with none for 2 days after it was won (`raffleOpen`).
    `raffle_posts` by license, email id and account hash; 200 posts a day; embeds go 10 to a message, under 5,500 characters
    (`raffleChunks`: Discord takes 6,000). Each claim is a lease held until Discord accepts its message (`raffle_posts.sent`, in
    the table from the start; the review of 1.9.167: a request cut off between claiming and posting, by a D1 error, its client
    going or `waitUntil`'s 30 seconds, left wins that never posted): a win another request holds answers "failed", one whose
    request stopped is taken over after 15 minutes (`RAFFLE_CLAIM_STALE_MS`; it may post twice if Discord took it just before
    the stop), and a refused post gives back only its own call's claims, so the next run tries it again. The day's 200 count
    only the rows a call adds: a win whose row the day already has (sent, or a claim never sent) takes no room, so a cut-off
    call's claims are taken over at the cap too, while a new win waits (the second review), and each claim checks the day's 200
    again in the claim batch's own transaction, so two calls at once never pass them together (the third review: they could
    post 210). Nothing is billed or posted to the owner's channel.
  - `/admin/raffles` answers the webhooks only (`{hooks: {set, posted, failing}}`); the order alerts' review page no longer
    names the drawings. Tests: `e2e.mjs`'s Target drawing wins section (every win `kept` and nothing written, read or posted;
    rows from before served to no one and purged; a passed id `unknown`, also one still in `raffle_wins`).
  Since 2026-11-06 (the owner's request, with a screenshot of two Target orders shipping to a buyer: "a function to share
  this a specific buyer that has FAFO… I want to send this to his Order page"; their choices: its updates too, the ship-to name
  and address with the tracking, remembering the address for future orders, never billed) the sender can also send any order
  to a buyer it picks, whatever account it was on: `GET /alerts/buyers` (sender only) lists every license not turned off (Discord
  name, last4) and keys made by hand that sent slots and are still on the list, each with the name it last sent slots under, by
  an id that's the first 16 hex of its key hash (never a key); `POST /alerts/share {to, events}` (sender only, up to 200; 400 for
  its own FAFO, 404 unknown, 410 a license turned off or a key off the list, 503 while the GitHub list can't be read) keeps each
  step as that buyer's alert with the same oid and row as an alert for an account given to them (so the two are one order
  there), with the slot's `profile` when its `account` is one given to that buyer (else empty; one an event marked `auto`, a
  remembered address's, has on an account given to another buyer is refused: `other`; an account of the owner's own slots, or
  one given out after the order, by POST /alerts' rule, counts as none), and the ship-to name (80), address
  (160), up to 5 tracking numbers (known carriers, else `other`) and each step's date (`dates`, kept as first sent, none
  in the future) in D1 `alert_details` (a new table, by buyer, store and order number, kept 60 days after the order was last
  sent), written with the step in one D1 batch, which `GET /alerts` gives with each of that order's rows (`shipTo`,
  `shipAddr`, `tracking`, `dates`). It answers each event's result in order (`res`: sent, already, updated, bad, other).
  Details that change with no new step move the order's one `update` row on (`stage` "update", upserted with a new id and
  time), which only page 1.9.138+ reads: older pages skip a step they don't know. POST /alerts gives a step sent before its
  alert (`profile` '') the slot's profile and moves the update row on too. Not billed on its own (no `alertLine` or `cancelStmt`), and the buyer's own Discord
  webhook gets the steps as before, never an update or the address. Page 1.9.138 below.
  Since 2026-11-19 (the owner: "Is there a way to invoice him automatically anytime I use the function 'send to buyer' on the
  dashboard?"; their choices: the box ticked every time, and a remembered address's orders billed if it was ticked when the
  address was remembered) an event with `bill: true` (page 1.9.161's **Add to their invoice**, below) also puts the order on
  that buyer's invoice (`shareBill`, only with payments on, `billCtx` made once per request): as the Billing page's Add a
  checkout puts one there (`ownerOutcome`: not where that page wouldn't bill it, by `billable`'s reasons, such as the owner's
  own FAFO, before billing or Friends and Family's charging started, or a paid monthly plan's days; nor one already on their
  invoice or on another buyer's; `lineStmt`, source `owner`, so
  the buyer's Invoice says "Added by your seller"), on the account it was placed on (`acctHash`), the slot's profile when it's
  their slot's, priced by its amount before tax (`lineBasis`: the event's `sub`, else its total ÷ 1.115; Friends and Family
  $5), due by the Sunday after. A `canceled` step with `bill` takes it off every buyer's invoice the owner or an alert put it
  on, as POST /alerts' cancel does (`cancelStmt`: unpaid, unwaived lines, never a buyer's own report), so one the owner moved
  to another buyer comes off the first's too (the review of 1.9.161); `expireFor` closes a pay session holding one. The answer
  adds `bill`, one per event
  (null for one without `bill`): "added", "had" (already on their invoice, also when the same order came as an alert for an
  account given to them: one line per buyer, store and order number), "not", "off" (payments off), "canceled", "none", or null
  when writing it failed (the page sends it again). The page sends a cancel with `bill` only for an order Send to buyer put on
  an invoice, once (page 1.9.161 below), so one the owner charges again stays. An `auto` event (a remembered address's) not on
  their invoice already ("had" comes first, so its cancel still takes it off) is billed by the rules that would bill it anyway,
  else "not": on one of the buyer's own accounts (one they sent as a slot, `billing_accounts`), only on a day it was out as
  their slot (`inWindow`, a store typed as Costco read as `costco`; the third review); on an account given to them, as
  `alertLine` bills it (from the Eastern day it was given, never after they pulled that slot; the fourth review), by the
  account's row whatever the order's date (`givenRow`: alertsShare's own date check would drop an older order's, which was
  then billed as an account of the owner's; the fifth review). One the owner sent by hand is billed whatever its account. Nothing for an event the worker refuses (`bad`, `other`). A buyer's FAFO
  that reports a checkout on such an order still isn't billed for it (`billingCheckouts`). `e2e.mjs` sends Tess's orders with
  `sub` and with only a total, twice, cancels them, one already on her invoice from an alert, that one to Gina (on another
  buyer's invoice), one moved to Gina and canceled there (off Tess's invoice), a paid and a waived one canceled (kept), a
  remembered address's order on her own account out of its slot window (not billed) and in it, by hand and on another account
  (billed), one already on her invoice ("had"), one on her given account after she pulled that slot (not billed; by hand it is)
  and before, one from days before it was given out (not billed), Gina as Friends and Family at $5, the owner's own FAFO, and
  payments off.
  Since 2026-11-07 (the owner's request: "make it to where the email gets forwarded to that specific buyer too… I choose to
  allow them to see the emails that are being used because these are my close friends"; their choices: to the buyer's own
  inbox, every email about the order, and the account shown) the account a shared order was placed on goes with it: D1
  `alert_accounts` (a new table, by buyer, store and order number, kept as `alert_details`), written by `/alerts/share` from
  each event's `account` on every send (so it's kept 60 days after the order was last sent), which `GET /alerts` gives as
  `account` on every row of that order (a changed one moves the update row on). An alert for an account given to a buyer never
  names it on its own, but once the owner sends that order to that buyer it does (the owner lets the buyers they send orders to
  see the accounts' emails; the forwarded emails name it anyway). And the owner's FAFO forwards the store's emails about those
  orders to the buyer's inbox (page 1.9.139, desktop 15, below), claiming each one here first: `POST /alerts/forward/claim
  {to, dest, ids}` (sender only, up to 100 ids, each 24 hex, a hash of the email's Message-ID; `dest` a hash of the address
  they go to, so one corrected after a typo gets them all again; D1 `forward_claims`, by buyer, dest and id, only hashes kept,
  180 days; the ids are read back with `json_each`, as D1 binds at most 100 values a query) answers `{claim, claimed, done,
  busy}`, and `POST /alerts/forward/done {to, dest, claim, sent, released}` marks those sent or lets them go again, only for
  that claim, so two computers on one mailbox send each once; a claim never marked sent can be taken again after 15 minutes
  (`FWD_STALE_MS`). A buyer's FAFO that reports a checkout on an order the owner sent them (`alert_details` or `alert_accounts`
  has it; a page before 1.9.139 takes its forwarded email for an order of its own) isn't billed for it (`billingCheckouts`).
  Since 2026-11-12 the worker keeps the owner's **Interests** list. The owner's request, with 30 Target SKUs: "Create an
  'Interests' tab between IMAP and Submit. Interests include sets of Skus that I input for buyers to see if they want me
  to run that on their profiles or not… give a description with picture. Create checkbox for buyer to tick. These skus
  will be imported along with buyer's submission of profiles." Their choices: every buyer sees it, and the SKUs reach the
  owner as "A file only".
  - **Tables** (new): D1 `interest_list` holds one row, the list as JSON with its `rev`. `interest_pics` holds pictures:
    an owner's upload, keyed `h` + its hash, or a TCGplayer product's, keyed `t` + its id. A TCGplayer picture is fetched
    with `pictureImage` the first time it's asked for, then kept.
  - **Seed:** until the owner's FAFO first saves a list, it's `INTEREST_SEED` (`license-worker/src/interest-seed.js`).
    That's the 30 SKUs, looked up on 2026-11-12 from search results (target.com couldn't be opened from here), with names,
    descriptions, sets and TCGplayer products for pictures. Three numbers no source tied to a product are named "Target
    item <n>" for the owner to name.
  - **Additions** (1.9.143; the owner's request, 2026-11-12, with a tracker's list of 24 products "that may be dropping on
    friday": add the 13 new ones and keep the rest): `INTEREST_ADDS` (`{id, items}`, in `interest-seed.js`), each put on
    the list once, saved or not (D1 `interest_adds`, new: the ids applied), so a product the owner takes off afterwards
    stays off.
    - The seed has every addition. Its rev is `seedRev`, the number of additions, so a FAFO holding 1.9.142's seed (rev
      0) fetches it again: never take an addition out of `INTEREST_ADDS` once it's out. They're noted as applied with the
      owner's first save, in its batch.
    - A saved list without them gets the products it doesn't have (by store and SKU; one already there keeps the owner's
      version) at its end, with rev + 1 (`interestMerge`, `interestList`), in one batch that notes them as applied only if
      that list is the one saved. A row at the seed's rev or below that has them all gets a new rev too, since the worker
      from before may have saved one while this one deployed. A first save made from the seed is a 409 if a row appeared
      meanwhile (`ON CONFLICT DO NOTHING`), and saves go by the row `RETURNING rev` gives, since local D1 counts a
      trigger's writes in `meta.changes`. A call that finds an addition applied after it read the row reads it again once.
    - An addition that can't be read or written waits for the next call, and the list is answered as it is.
    - The first, `2026-11-13-friday`, is Friday's 13, looked up like the seed's: Unova Heavy Hitters Premium Collection
      (Black Bolt & White Flare), 30th Celebration's Big Tin 4-Pack, Ditto Premium Collection, Battle Deck: Umbreon ex, the
      Night and Day Ultra-Premium Collections and the Mew and Mewtwo Figure Collections, Delta Reign's Booster Bundle, Elite
      Trainer Box, Three-Booster Blister and Booster Display, and the Mega Charizard X ex Ultra-Premium Collection (Mega
      Evolution).
  - **Items:** `{sku, store, name, about, set, pic, tcg}`, checked by `interestItem`. A SKU is 3 to 24 letters, digits or
    hyphens; the store is Target or Pokémon Center; a name is at most 120 characters, a description 400, a set 60. A list
    holds at most 300.
  - **`GET /interests?rev=`** (license Bearer) answers `{rev, owner, items}`, or `same:true` when the rev matches. Each
    item carries its picture's `ref`; the owner's answer also has `pic` and `tcg`.
  - **`PUT /interests {rev, items}`** and **`POST /interests/pic {data}`** are for the owner's FAFO only (`ownerHash`;
    403 otherwise). An upload is a WebP, JPEG or PNG data: address of at most 150 KB, typed by its bytes.
    - A save only goes through over the rev it was made from; otherwise 409 `{error:"changed", rev}`.
    - The same D1 batch drops the pictures no item shows any more (an upload only once it's a day old).
  - **`GET /interests/pic/:ref`** needs no license, since an `<img>` can't send one. It serves only a picture the current
    list shows.
  - **`/submissions`** takes `interests` (`{storeKey: [sku]}`, page 1.9.142+). For each store the batch sends profiles
    for, the list's items at that store that were ticked go, in the list's order (`batchSkus`).
    - They go right after that store's other files, as two files with the same SKUs in the same order (`skuFiles`; the
      owner, 2026-11-20, with a screenshot of a buyer's `-target-skus.txt`: "add another sku list labeled Valor. Must have a
      comma after each sku. Like this 88897899,89444931,…", then "Label the original sku list Shikari Sku"):
      `<buyer>-<store>-shikari-skus.txt`, one SKU per line with CRLF between (named `<buyer>-<store>-skus.txt` until then),
      then `<buyer>-<store>-valor-skus.txt`, all on one line with a comma between each and none after the last, as the
      owner's example. The message doesn't change.
    - Anything malformed, or a list that can't be read, sends no file rather than failing the batch.
  - **Sent on their own** (2026-11-17, the owner: "Include a submit button in Interests, that way buyers doesn't have to
    unsubmit and submit their profiles again. Submit can directly send sku numbers to FAFO's discord"; page 1.9.155):
    `POST /interests/send {interests: {storeKey: [sku]}, name}` (license Bearer; 401; 503 for a key made by hand while
    GitHub's list can't be read; 403 for the owner's FAFO; the body at most 32 KB and a JSON object).
    - It keeps the SKUs on the current list at their store, in the list's order (`interestWants`, `interestKept`, which
      `batchSkus` also uses), and posts one message to `DISCORD_WEBHOOK_URL`: "🎯 **<buyer>** sent their Interests: Target 4
      · Pokémon Center 2" (a second line names the Discord name and the license's last four), with a file per store named
      and written as batches name and write theirs (`buyerSlug`, `storeSlug`, `skuFiles`: `<buyer>-<store>-shikari-skus.txt`
      and `-valor-skus.txt`), or "… cleared their Interests: no
      products picked" with none.
    - The same picks as the last post (`interestSig`: the first 16 hex of SHA-256 of the kept picks as JSON, store keys
      sorted, empty stores left out) answer `same` and post nothing. 20 posts a day per license (`INTEREST_SENDS_PER_DAY`,
      reserved before posting and undone when Discord refuses: 429 `limit`, 502 `discord`).
    - D1 `interest_sends` (new: `key_hash`, `day`, `n`, `last_at`, `last_sig`; the picks aren't kept), and `GET /interests`
      answers a buyer's `sent: {at, sig}` (null before the first).
  - Page 1.9.142 below.
  From 1.9.57 a store waiting for a login is linked to the saved login with the profile's email on
  its own: once per vault at unlock (`settings._linkedByEmail`), on Import profiles and inbox
  submissions, and by ticking the profile in the store login editor (`linkByEmail`).
  From 1.9.50, pulling a submitted slot sends `POST /pull` (`keyId` is the key, or `CSV`), which
  posts a plain list (store, profile name, account email, card brand and last 4) to the same
  channel, only for keys that license already sent submissions to. Pull alerts never carry card
  numbers or passwords.
  From page 1.9.113 it also finds product pictures for orders (`GET /pictures/find?q=`, license Bearer; 1.9.113 below):
  the sealed Pokémon TCG product in TCGplayer's catalog, as tcgcsv.com publishes it daily (category 3's groups and each
  group's products), whose name has the same words as the order's once both are written the same way (`pictureWords`,
  `pictureFits`: ETB, Pokémon Center's own edition, Booster Display = Booster Box, set codes off, a series' name one word
  `s_…` that a store's name may have and the catalog's sub-sets don't, but a product of another series never fits), with
  its picture as a `data:` address from TCGplayer's image servers. Never a near match: a word either side lacks, or two
  products that fit, is no answer. Lists are kept a day (D1 `picture_lists`, read at most `PIC_BUILDS` per ask, answering
  `more` only while a picked group was never read; one that can't be read is tried again after an hour, its last copy
  used meanwhile) and answers a week, nothing found 6 hours (an hour when a list couldn't be read) (`picture_finds`); a
  license gets `PIC_ASKS_PER_DAY` (300) asks a day not answered from those (`picture_asks`, a count per day, kept two
  days; 429 past it). `/admin/pictures?q=` shows what a name finds and why.
  Since 2026-10-17 (the owner's request: "hide the generate tab… only allow premium buyers to use it"; they mark them
  themselves) it keeps who's **premium** (D1 `premium`, by `key_hash`): `GET /premium` (license Bearer) answers
  `{premium, owner}`, where `owner` is the license that sends order alerts (`currentAlertSender`), the seller's own FAFO,
  which is premium too. `POST /premium/list {name}` (10 a day per license, D1 `premium_lists`) posts a link to the channel,
  and `/premium/list/:id?t=…` (24 hours; views GET, changes POST) lists every license that isn't turned off, by Discord name
  and the name it last sent slots under, with Make premium or Remove premium (one that isn't premium reads Standard, so
  searching "premium" finds only premium ones; the search is kept per tab in sessionStorage), and a box for a key made by
  hand (checked against the GitHub list). A premium license that's turned off shows as "License turned off" (one made by
  hand as "Key expired", or "Not on the list of keys any more") until premium is removed, and isn't counted in "N of M
  buyers are premium", nor is the owner's own FAFO. Never a whole key on the page. While the GitHub list can't be read
  (`ghListHas` answers `null`: nothing read yet), a key that isn't in D1 gets 503 from `/premium` (`premiumGet` decides
  from one look at each list), not 401, so the app keeps its last answer. `/admin/premium` lists them. Pages
  1.9.127 and 1.9.129 below.
  Since 2026-10-18 (the owner's request: "Create payment option. $10 per checkout or $25 a month plan or 10 slots") it
  takes **payments through Stripe**, dormant until the owner adds the secrets `STRIPE_SECRET_KEY` and
  `STRIPE_WEBHOOK_SECRET` (`billingOn`; setup in `license-worker/README.md` → Payments). Plans: $10 per checkout
  (`PRICE_CHECKOUT`; $5 from the owner's change on 2026-11-12 to 2026-11-13, below; a line already on an invoice keeps what
  it was billed) (one order is one checkout, due 3 days after it until 1.9.144's Sundays, below, free if the store cancels
  it before it's paid; no automatic refund after),
  or monthly, $25 for 10 slots switched on at once with nothing per checkout, plus one add-on of 15 slots for another $25.
  Since 2026-11-12 (the owner's requests: "Maybe I want to change it to $10 later", then "Remove $25 plan completely") the
  price per checkout is the owner's to set, and the monthly plan isn't offered (worker and page 1.9.143):
  - **The price:** Price per checkout on the Billing page, $1 to $100 (`PRICE_MIN`, `PRICE_MAX`, `priceCents`), kept as
    `price:checkout` in `billing_config` (one price for test and live) and read in SQL as each line is written (`priceSql`
    in `lineStmt`; `checkoutPrice` for pages and `GET /billing`'s `prices.checkout`), else `PRICE_CHECKOUT` ($10 since
    2026-11-13, below). A new checkout takes the price of the moment it's added; lines already there keep theirs, and so do
    payments and refunds. A change posts "💲 Price per checkout: $10 → $12 (from now on; checkouts already on an invoice
    keep their price)" to the channel; the same price writes and posts nothing (one D1 batch reads the old price and writes
    the new one).
  - **No monthly plan** (`monthlyOffered`: only with `BILLING_MONTHLY = "on"`; production has none, and the tests pass it
    to each payments worker, `on` or empty, so they don't depend on `wrangler.toml`):
    `/billing/plan` monthly and `/billing/checkout` `monthly`, `extras` and `resume` answer 409 "The monthly plan isn't
    offered any more." (`NO_MONTHLY`), and so does `invoice` for a subscription still being set up. `GET /billing` says
    `plans: ["checkout"]` (`plansOf`; both when offered), a buyer whose plan is monthly with no live subscription counts as
    having none (`no-plan`, never `setting-up` for a plan that can't start), and one with a live subscription keeps it
    (coverage, Cancel, paying a failed invoice, its slots, `over-limit`) until it ends, with no extras to add or remove.
    `/slots/limit`'s `canRequest:false` is only for those. The Billing page says how many still have one. The monthly
    code stays, for them and for the tests.
  Later on 2026-11-12 (the owner's requests: "Change invoice due date to every Sunday", "Change friends and family cost to
  $5"; they skipped the follow-up questions, so the defaults below were chosen and told to them) checkouts are **due every
  Sunday** and **Friends and Family pay $5** (worker and page 1.9.144; the price as set out on 2026-11-13, below):
  - **Due dates:** a checkout is due at the end of the first Sunday strictly after the day it counts from, US Eastern time
    (`DUE_TZ`, with DST), so it's overdue from Monday 00:00 Eastern; a Sunday's is due the next Sunday. `due_at` stores
    Monday 00:00 Eastern minus 1 ms, so every `due_at < now` stays as it was. Helpers: `etDay`, `etMidnight` (with
    `usMidnight`, the US rule, as a fallback), `sundayEndAfter(day)`, `sundayEndOnOrAfter(ms)`, `dueNow(now)`.
    - A new line counts from the later of its order's day and the Eastern day it's written, so a late alert, a late
      report or a past date added by hand is never overdue on arrival. A take-over keeps the later due date.
    - Charge again, dispute Keep, Undo waive and held lines released when a plan ends are due `dueNow`, never earlier
      than they were (`MAX(due_at, …)`, Charge again too), and the Billing page's messages name the date it has then
      ("It's owed again, due Sunday, Nov 15.").
    - Unpaid lines from before moved once to the Sunday on or after their due date, never earlier (`dueSundays`, one
      statement, with the marker `due_sunday` in its batch; for an hour after the marker each isolate re-runs it at most
      once a minute on lines written meanwhile, for the worker from before still answering during the deploy). Its list
      of Sundays stops 400 days from now (`DUE_AHEAD_MS`; a line due later, an order dated years ahead, keeps its date),
      and when a Sunday's end doesn't move on (near the year 10000), so it always ends.
    - `GET /billing`'s `prices` adds `dueRule: "sunday"` and `dueTz`, and keeps `dueDays: 3` for older pages, which say
      "due 3 days after it" until they update (their Due by column is right). The Billing page shows due dates in
      Eastern time ("Sun, Nov 15").
  - **Friends and Family pay** $5 per checkout (`PRICE_FAMILY`, always: 2026-11-13, below). Only checkouts placed after
    the Eastern day of `family_from:<mode>` are billed to them (stamped beside `on_since` by the first billing request that
    finds it missing). An order dated that day or before is `family-before`, since an order's day is local and may be from
    before the stamp, and their FAFO's `report.from` is the day after.
    - `c.who` gives `family` (the class `exemptOf` gives) and `famPrice` (`PRICE_FAMILY`); `exempt` is now "owner" or
      null, never "family", so every `w.exempt` check still means "not charged at all". The owner's own FAFO stays free.
    - Billed Friends and Family are on pay per checkout with nothing to pick (`plan` "checkout", `plans` ["checkout"];
      monthly and extras answer 409 "Friends and Family pay per checkout."), keep the slot limits the owner gave them
      (`planSlots`), and are refused Submit only while a checkout is overdue or a payment is disputed. `prices.checkout`
      is their own price, and `prices.family` goes to everyone.
    - Lines take the price of the buyer's kind as they're written (`priceSql(key, …)`; never a $0 line). Unpaid lines a
      Friends and Family buyer already had keep their amounts and show on their invoice (no automatic waive), where they
      were hidden while they weren't charged. None comes back already overdue, which would turn Submit off at once: when
      their billing starts (`family_from` first written in `onSince`), the same D1 batch makes every unpaid line of theirs
      (canceled and waived too) due the coming Sunday at the earliest, `MAX(due_at, dueNow(now))` (`familyRaise`: who's
      Friends and Family as `exemptOf` and the Billing page work it out, only while `family_from` holds that call's stamp,
      so a request that lost the race, or a repeat, moves nothing).
    - Charge on a Friends and Family buyer also sets their plan to pay per checkout, so they never get `no-plan`; orders
      from before Charge stay `charge`, never billed. A paused subscription never holds lines.
    - The Billing page's rows say "Friends and Family · $5 per checkout", their status follows the usual chain, and its
      sums count them; `/admin/billing` adds `prices.family`, `familyFrom` and `dueSunday`.
  On 2026-11-13 (the owner, in reply to 1.9.144's screenshots, whose Billing page had a box for the Friends and Family price
  under Price per checkout, both $5: "Friends and family are always 5 dollars but everyone else is 10 or can be set for
  more later") the prices are **$5 for Friends and Family, always, and $10 for everyone else**, which the owner can change
  (in the 1.9.144 worker, before it was deployed; the details below were chosen for the owner):
  - **Friends and Family:** `PRICE_FAMILY` (500), fixed. The Billing page has no box for it, and a Save from a page opened
    before (`action=price-family`) writes and posts nothing ("Friends and Family always pay $5 per checkout."). A
    `price:family` row in `billing_config` is never read: `priceSql("family", dflt)` is the default it's given (bound to
    `PRICE_FAMILY` in `lineStmt`), and `checkoutPrice(env, "family")` is `PRICE_FAMILY`. With no $0 any more, the worker
    never answers `exempt: "family"` (`billingBuyer` lost its `family` argument, `priceCents` its `free`, `WHY_TEXT` its
    `family`), `familyRaise` runs only when `family_from` is first stamped, and the page keeps its handling of `exempt:
    "family"` for an older worker's answer. `GET /billing`'s `prices.family` is 500, and `prices.checkout` is 500 for them.
  - **Everyone else:** `PRICE_CHECKOUT` (1000) to start, and the Price per checkout box as before ($1 to $100, a note on
    each change, lines on an invoice keep theirs), whose hint adds "Friends and Family always pay $5." The Billing page's
    prices line says "Friends and Family pay $5 per checkout, due the same way." always.
  - **Moved to $10 once** (`priceTen`): production's worker before had $5 to start, and the owner may have saved a price
    below $10. The first request after the deploy with payments on moves it: one D1 batch reads the price before (one
    saved, else `PRICE_BEFORE`, 500), writes the marker `price_ten` (`INSERT … ON CONFLICT (k) DO NOTHING`, a value only
    that call has) and saves '1000' as `price:checkout` when the price before was below $10 (one saved lower, none, or one
    outside $1 to $100) only while the marker holds that call's value; one of $10 or more stays. With none saved it's saved
    too, so the 1.9.143 worker, which reads none as $5, bills $10 as well while it still answers during the deploy, or
    after a rollback in Cloudflare (the review of 1.9.144). The call that wrote the marker posts "💲 Price per checkout:
    $5 → $10 (from now on; checkouts already on an invoice keep their price)" (the real amount before; $5 with none saved).
    Each isolate reads the marker once and then never again (`priceDone`). It runs in `onSince`, after `dueSundays`: every
    path that writes a line gets there first (`billable` calls `c.from()`: POST /alerts, POST /billing/checkouts, Add a
    checkout, Paste), and so does `GET /billing` (through `c.who`). It also runs at the top of the Billing page, GET and
    POST (so a Save from a page opened before the deploy comes after it), and in `/admin/billing` (its `priceTen` is when).
    A Save of the price writes the marker too, in its batch, if it isn't there, so a price the owner saves on this worker is
    never moved by it, also when a D1 error stopped `priceTen` at the top of that page (the review reproduced a later
    request moving a saved $8 to $10). Charge again, Undo waive and a plan ending write no new amount. With payments off it
    waits. Errors are logged and never fail the request. The tests make a call lose the race to the marker (a trigger in
    the local database writes another value first: that call saves and posts nothing) and make `priceTen` fail before a
    Save.
  On 2026-11-16 (the owner: "Friends and family are always $5. Orders that is before $1-49.99, $5. 50-99.99, $10.
  $100-149.99, $15. 150-199.99, $20. Anything over 200 is $25. All prices are included before tax."; the details below
  are defaults chosen for the owner) a checkout is **priced by the order's amount before tax** (worker and page 1.9.154):
  - **Tiers** (`PRICE_TIERS`, `tierPrice`): $5 under $50, $10 from $50 and $15 from $100, since 2026-11-20 (the owner:
    "Fee per checkout, based on the order total before tax, at every retailer: Under $50: $5, $50 to $99.99: $10, $100 and
    over: $15. let's change the fee for checkouts"); from 2026-11-16 to then, $5 under $50, $10 from $50, $15 from $100, $20
    from $150 and $25 from $200. Worker only: pages 1.9.154+ show `GET /billing`'s `prices.tiers` (the plan card's "$5–$15",
    its rows, the footer), and lines already on an invoice keep the amount they were written with, $20 and $25 too.
    Friends and Family pay `PRICE_FAMILY`, $5, whatever the amount; the owner's own FAFO is never charged.
  - **What a line is priced on** (`basis`, in cents, `lineBasis`):
    - the page's `sub` (on POST /alerts events and POST /billing/checkouts orders, page 1.9.154: the email's Subtotal,
      else qty × unit price; none when the total is below it, or for a second item);
    - else its `total` (with tax) less the most US sales tax can be (`TAX_MAX`, 11.5%: total ÷ 1.115, so tax never
      pushes an order a tier up; shipping still counts);
    - else nothing: the **price when the amount isn't known**, which is the old price per checkout box (`price:checkout`,
      $1 to $100, $10 to start; a change posts "💲 Price when the amount isn't known: $10 → $12 …", and priceTen's one-time
      post says the same);
    - on the Billing page, Add a checkout's "Order amount before tax" and a pasted line's first "$" amount are basis
      `owner` (`PASTE_AMOUNT_RE`: never inside its email; not right after a minus sign or a dash, nor in brackets, which
      are discounts; a spaced dash is a separator, as in "Success - Target - $59.98").
    - Money is read strictly (`moneyCents`: an optional "$", digits with thousands commas, at most 2 decimals, over 0 and
      at most $100,000; anything else is none). `sub` is never kept with an alert.
  - **Kept:** a line keeps the amount it was written with, so unpaid lines from before keep theirs. One exception: a line a
    buyer's FAFO reported with no amount (a page before 1.9.154) takes the price an alert or the owner brings when they
    take it over, unless an open pay session holds it (`PAYING_SQL`). The Paste check and Add say which happened ("Will
    take over their FAFO's report · $20 · on $180.00 before tax", or "· keeps $5 · …", with "they're paying it now" when
    a session holds it). Pay reads the claimed lines' amounts again after claiming its session and answers 409 "Your
    invoice just changed. Try again." if one moved meanwhile, so Stripe never charges a line's old amount.
  - **Stored** in `billing_line_basis` (a new table: `line_id`, `basis`, `basis_from` sub | total | owner | family,
    `total`), written in the line's D1 batch, only for the line it made or re-priced (never one a pay session holds).
    Every Friends and Family line has a row saying `family` (its basis 0 when none is known), so they read "Friends and
    Family price", also after Charge, never a basis a tier contradicts or "amount not known".
  - **GET /billing** adds `prices.tiers` (`[{below, price}]`, the last `below` null) and `prices.unknown`, and each line
    `basis`, `basisFrom` and `basisTotal` ("$64.18", for total). `prices.checkout` is still Friends and Family's $5 or the
    unknown-amount price, so pages 1.9.130 to 1.9.153 say "$10 per checkout" and "Each new checkout is $10 (ones already
    on your invoice keep their price)" until they update, while their rows show the real amounts.
  - **The Billing page** names the tiers, has the note under each amount ("on $59.98 before tax", "on about $57.56 before
    tax (from the $64.18 total)", "amount not known", "Friends and Family price"), and `/admin/billing` adds the tiers.
  The owner's words: "Buyers that I already approved should not be charged for anything", so **Friends and Family**
  (`exemptOf`): everyone issued a license before payments came on (`on_since:<mode>` in `billing_config`, stamped by the
  first request that sees the keys), every hand-made key, and anyone the owner moves there, was never charged or refused
  and keeps their slot limits (from 1.9.144 they pay $5 per checkout, above); the owner's own FAFO (`currentAlertSender`) too. Anyone else not covered by a paid month
  pays per checkout on the slots they sent, plan picked or not (the owner's choice); a plan only decides whether they
  can submit. Checkouts (`billing_lines`, unique per buyer, mode, store and order number): orders on accounts the owner
  gave out, from POST /alerts (placed from the day given out, not after the buyer pulled that slot, `billing_pulled`;
  any sender's 'canceled' voids by order number; the day given out is an Eastern day since 2026-11-18, `etDayEnd`, as
  Paste's match of an account given out is: an order's day is the owner's FAFO's local one, and by UTC days an account
  given out on a US evening after midnight UTC left that evening's checkouts unbilled and unmatched); orders on the buyer's own accounts reported by their FAFO
  (`POST /billing/checkouts`), billed only while that account was out as one of their slots (`billing_accounts`: the
  slots CSVs' emails, hashed with `acctHash`, recorded once a batch is posted, closed by a pull the owner was told of,
  deleted with the lines reported on them when the batch is declined, `declineLines`); and the owner's, added by hand or
  pasted from the bot's success log on the Billing page. A buyer cancel only voids their own reported lines (and the
  owner's on their own accounts). Coverage (`billable`): from `on_since` (or `charge_from`, when the owner moves a buyer
  out of Friends and Family), not on a day a paid monthly invoice covers (`billing_subs.paid_through`, which only moves
  once Stripe says the invoice is paid); a checkout while a renewal is being charged or retried is held (`held_sub`),
  then free if it's paid or due if the plan ends. **Submit** refuses with **402** `{error, billing:{reason, …}}` (never
  401 or 503, which older pages read otherwise) before the batch is claimed (`billingGate`): `no-plan`, `overdue`,
  `past-due`, `setting-up`, `disputed-payment` (a bank dispute holds Submit until the owner clears it), or `over-limit`
  (a monthly buyer with more on than the plan: 1.9.130 sends `on`, and the worker counts the CSV rows too); the channel
  hears of a refusal at most every 6 hours per buyer, saying when it came from a FAFO too old to explain it.
  `/slots/limit` answers a monthly buyer's plan slots with `canRequest:false` (POST /slots/request 409s "Add 15 slots in
  Invoice" while the monthly plan is offered, else "Your monthly plan has N slots"). Stripe: `Stripe-Version:
  2026-09-30.endive` pinned (`stripe`), Checkout sessions with card and Link only, one open 'pay' session per buyer (a partial unique index on `billing_payments`), the amounts worked out here, one Customer
  per buyer and mode, prices made by lookup key (`ensurePrices`). It never trusts a webhook's payload: each event makes it
  fetch the session or subscription again (`fulfillSession`, `syncSubscription`), so repeats and order don't matter, and
  `reconcile` asks Stripe again from GET /billing and Submit, so a missed webhook changes nothing. A payment for lines
  canceled, waived or paid meanwhile refunds the difference by itself. A second monthly subscription is canceled at
  once (the owner refunds it). `stripeMode` (a key with `_live_` in it is live) keeps test and live rows apart, and in test
  mode only licenses the owner marks **Tester** see billing. The buyer's page asks `GET /billing` (state, lines, what to
  report, `report.accts`), `/billing/plan`, `/billing/checkout` (`pay`, `monthly`, `extras`, `cancel`, `resume`,
  `invoice`; answers a Stripe URL the page shows as a link), `/billing/dispute` ("Not my seller's checkout?", answered
  Waive or Keep by the owner). The owner's **Billing page** (`POST /billing/list` from the owner's FAFO only, 10 a day;
  `/billing/list/:id?t=…`, 24 hours, changes by POST then 303): what's owed, overdue and paid, whether order alerts are
  coming in (without them assigned-account checkouts aren't billed), every buyer's plan and status, and per buyer Friends
  and Family / Charge, Tester, Clear dispute hold, the invoice with Waive, Undo waive, Mark paid, Charge again and the
  dispute answers, Add a checkout, and Paste checkouts (preview, then Add). `/billing/done` is Stripe's return page (Back
  to FAFO for the web). `/admin/billing` sums it up. Tables `billing_*` (12, new only). Page 1.9.130 below.
  Since 2026-11-14 (the owner, with a screenshot of the web version's saved inboxes, each with a disabled Test and "Status
  shows in the desktop app": "how come I can't test the connection while on the website?"; offered a test from this worker,
  with its caveats: "put it in 1.9.149") it **signs in to an inbox for the web version's Test**.
  - **The route:** `POST /inbox/test {email, password, host, port}` (license Bearer; 401; 503 while GitHub's list can't be
    read; the body at most 2 KB, read with a cap, never in the URL; its JSON parsed in a `try` that never logs, since V8
    quotes the input in a parse error and the router logs uncaught errors' stacks).
  - **Where it connects:** `cloudflare:sockets` over TLS to port 993 only (400 `port`), on a DNS name that isn't local,
    private, reserved or ours (`imapHostOk`; 400 `host`). Everything is checked before any connection. A public name that
    points at a private address is left to Cloudflare's runtime, which by its documentation can't reach those; wrangler's
    local runtime can (it allows private addresses), so the e2e can't show it.
  - **How it signs in:** only after a `* OK` greeting, as the desktop's imapflow does (`src/imap.js`, `imapSignIn`:
    AUTHENTICATE PLAIN when offered, else AUTH=LOGIN, else the LOGIN command with quoted strings or byte-counted literals,
    unless LOGINDISABLED). Then it opens INBOX read-only (EXAMINE), signs out, and closes without waiting (a close can hang
    on a TLS handshake never answered), all within 15 seconds.
  - **The answer:** `{ok:true, messages}`, or `{ok:false, why, text}`.
    - `why` is one of auth, blocked, account, server, connect, timeout, not-imap and method. A NO with a temporary code or
      words ("Too many simultaneous connections", "try again later") is `server`, not `auth`.
    - `text` is the server's answer without control characters, 200 characters at most, never an OK greeting's (Gmail's
      names the client's address; a BYE greeting's words are kept).
  - **Nothing about the inbox is kept or logged.** D1 `inbox_tests` (a new table) holds per license the day's count, its
    failed sign-ins and the running test's hold (`busy_until`, released by its own value). Limits: one at a time (429
    `busy`, also when its other test's hold was released between that statement and the read after it), 30 a day
    (`limit`), 10 failed sign-ins a day (`fails`, so it can't be used to guess a password; blocked, temporary and throttled
    refusals, timeouts and connection failures don't count), and 500 a day across every license (`everyone`, the day's sum
    of the counts, in the same statement: a bound if keys ever stop needing approval; a refusal under every other cap
    answers it only when that sum is at the cap, else `busy`).
  - **Caveats:** the sign-in comes from Cloudflare's network, so a provider may email a new-sign-in alert or now and then
    block it (`blocked`). Outlook.com may refuse password sign-ins over IMAP (Microsoft moved it to modern authentication in
    2024); the desktop meets the same answer.
  - **Test-only settings:** `INBOX_TEST_CONNECT` (`host=localhost:port` pairs), `INBOX_TEST_TIMEOUT_MS`,
    `INBOX_TESTS_PER_DAY`, `INBOX_TEST_FAILS_PER_DAY` and `INBOX_TESTS_ALL_PER_DAY` are for `test/e2e.mjs`, which checks
    `wrangler.toml` sets none of them. It runs the route against pretend IMAP servers, with a CA it makes with openssl and
    trusts through `NODE_EXTRA_CA_CERTS`, and sends bursts of tests on one license, which must answer `busy`, never
    `everyone` (the review's repro: about 4 keys in 10 got one before).

  Page 1.9.149 below.
  Since 2026-12-25 (the owner, with an account-manager export and a "Graph API ready" note: "Are we able to add this feature
  to fafo?", then "Can you make it for both outlooks and stacked imap bridge?") the Test also signs in to **Outlook with
  OAuth**, for inboxes whose export carries a Microsoft Client ID and refresh token instead of an app password (IMAP and
  SMTP XOAUTH2 are still supported for personal and work Microsoft accounts, so FAFO keeps its IMAP engine and only swaps the
  credential; no Graph REST). `POST /inbox/test` takes `{email, authMethod:"oauth", clientId, refreshToken, clientSecret,
  tenant}` in place of the password fields (`oauth = body.authMethod === "oauth"`): clientId (1–200), refreshToken (1–8000)
  and, when given, clientSecret (≤1000) are checked before any connection, and host is `outlook.office365.com`. It then
  trades the refresh token for an access token (`msAccessToken`, `MS_TENANTS` consumers | organizations | common, an unknown
  one → consumers) at `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token` (scope
  `https://outlook.office.com/IMAP.AccessAsUser.All offline_access` — the v2.0 scope resource is `outlook.office.com`, NOT
  `outlook.office365.com` (which is the IMAP server host, line 1.9.182 below); `MS_TOKEN_URL` with `{tenant}` overrides it for
  tests, test-only, checked out of `wrangler.toml`), and signs in with SASL XOAUTH2 (`imapSignIn`'s `accessToken`: requires
  `AUTH=XOAUTH2`, else `method`; a refused token's error continuation → an empty line → the tagged NO). A refused or expired
  token is a 200 `{ok:false, why:"auth"}` that counts as a failed sign-in, as a bad password does; a token endpoint that
  can't be reached is `connect`. It shares the one-at-a-time, per-day and all-licenses caps with the IMAP path, and keeps and
  logs nothing of the token. `e2e.mjs` runs it against a pretend Microsoft token endpoint (the good refresh token → an
  access token the pretend Outlook server accepts over XOAUTH2) and the leak check covers the OAuth credentials; sample,
  made-up values only (never a real token or Client ID in this repo). Pages 1.9.178 and desktop 17 below.
  Also since 2026-12-25 (the owner, after being offered both ways to get a refresh token: "Do both") **Connect Outlook
  account** mints the refresh token by Microsoft's device-code sign-in, so a buyer signs in once and FAFO fills it in, with the
  account's own Client ID or FAFO's own app. The desktop polls Microsoft directly; a browser can't (no CORS), so the worker
  proxies it: `POST /oauth/device/start` `{clientId?, tenant?}` (license Bearer) calls Microsoft's devicecode endpoint
  (`MS_DEVICE_URL` with `{tenant}` overrides it for tests, test-only, checked out of `wrangler.toml`; scope `offline_access`
  + IMAP + SMTP, `MS_DEVICE_SCOPE`) with the Client ID sent, else `env.MS_CLIENT_ID` (FAFO's own registered app — a Client ID
  is public; `deviceClientId`, else 400 `no-app`), and answers `{userCode, verificationUri, deviceCode, interval, expiresIn,
  message}`; `POST /oauth/device/poll` `{deviceCode, clientId?, tenant?}` polls the token endpoint with the device-code grant
  and answers `{status}`: ok (with `refreshToken`, never the access token), pending, slow_down, expired, denied, connect, or
  error (with text); a pending answer is a 200, as the page polls on it. 40 starts a day per license (`oauth_devices`, one row
  per license; `OAUTH_DEVICE_STARTS_PER_DAY`, test-only), polling uncapped; nothing of the device code or refresh token is
  kept or logged. `e2e.mjs`: start returns a code, polling it is pending then mints a refresh token, the FAFO-app fallback
  (`MS_CLIENT_ID`), denied/expired, no license 401, the daily start cap, and the leak check covers the device code and its
  refresh token. Register FAFO's own app once and set `MS_CLIENT_ID` here, the page's `FAFO_MS_CLIENT_ID` and the desktop's
  constant to the same GUID (the refresh token is bound to the Client ID it signed in with); README → Connect Outlook account
  has the Azure steps. Pages 1.9.178 and desktop 17 below. Never a real Client ID or token in this repo.
  Setup and admin commands are in `license-worker/README.md`; `npm test` there
  runs it end to end in Wrangler's local runtime.

- `desktop/`: the Windows app itself (Electron), recovered from the v1.9.49
  download. See "Desktop app" below and `desktop/README.md`.
- `web-worker/`: the web version, a Cloudflare Worker (`app`) at
  `https://app.fafoaco.com` (and still `https://app.orbit-app.workers.dev`), and FAFO's front page at
  `https://fafoaco.com`, whose button since 2026-10-13 is Login with Discord, to the app (the owner's request: no
  Windows download or "Windows 10 and 11, or any browser" on it; `/download` still redirects for old links, and since
  2026-11-13 to the newest release's `FAFO-Windows-<version>.zip` when it has one, else to the plain `FAFO-Windows.zip`:
  `downloadUrl`, `findDownload`, "The version in the download's name" below). The same day
  the owner asked for a look "similar to" aphrowuu.com (an ACO's site): `site.js` is now light with a dark theme (the
  system's, or the header's switch, kept as `fafo-site-theme` on fafoaco.com), Inter with the Bruno Ace SC wordmark,
  mockups of FAFO's own Submit and Orders screens with sample data, four stacked steps, a grid of features, an FAQ and a
  dark last call. Only the style is taken from that site, never its wording, logo or product photos, and what it says has
  to be true of the web version (no email sync there: orders come from pasted confirmation emails). It calls the seller
  the buyer's **runner** (the owner's word, 2026-10-13); the app itself still says seller, but for Interests from page
  1.9.156 (below). The page waits at
  most 800 ms for the feed's version line. Since 2026-10-14 (the owner's pick of four) FAFO's logo there is "Speed": a
  checked F, an arrow-tip A, motion lines trailing left and a small ACO under it (`web-worker/src/brand.js`, `logoSVG`,
  drawn inline in the theme's colours; the app shows it too from 1.9.128, below, and so do the front page's mockups of
  the app). The worker serves FAFO's icons on both fafoaco.com and app.fafoaco.com, which browsers ask for on their own, so
  the app got them with no new page: `/favicon.svg` and `/favicon.ico` (the checked F alone, which stays sharp in a tab)
  and `/apple-touch-icon.png` (FA over FO, 180 px). See "Web version and sync" below.
- GitHub Releases: the app links new users to
  `releases/latest/download/FAFO-Windows.zip` on this repo (`Orbit-Windows.zip`
  until 1.9.75; each release also carries the same zip as `Orbit-Windows.zip` and
  `ProfileVault-Windows.zip` for older pages). From v1.9.61 the "Release desktop
  app" Action makes these from `desktop/`. Since 2026-11-13 each release it makes also carries the same zip as
  `FAFO-Windows-<version>.zip`, the name fafoaco.com/download gives, so a browser saves it with its version in the name,
  and the sha256 line of its notes names that first.
  Run by hand with "Only add FAFO-Windows-<version>.zip to the latest release" ticked (`name_latest`), the Action builds
  nothing: it adds that name to the release that's out (v1.9.139 was the latest without it), a copy of its
  `FAFO-Windows.zip` checked against the release's own sha256 (GitHub's `digest` of the asset, else the notes' line),
  and names it in that line, changing nothing else. A run that stopped part way is finished by running it again: a name
  already there is checked (fully uploaded, the same sha256) and the line rewritten if it still has the old wording.

**The version in the download's name** (the owner's request, 2026-11-13, with a screenshot of Chrome's downloads showing
`FAFO-Windows (2).zip`: "anytime a new update is available, can you have the version in the description"). A browser names
a release download after the asset, so the asset carries the version:
- **Releases:** "Release desktop app" uploads the zip as `FAFO-Windows-<version>.zip` too, beside the three plain names
  that every page before 1.9.146 links (`releases/latest/download/FAFO-Windows.zip` and the others), which keep working; the
  notes' sha256 line names it first. Its by-hand mode (`name_latest`, above) is run once after this is merged, to add the
  name to v1.9.139, the release that's out; until then `/download` gives the plain name. Both scripts were tested with a
  stub `gh` kept out of the repo (already named, whole or not, the same zip or not, with the notes' line in either
  wording; a digest, only the notes' line, neither; a download that doesn't match; an upload, reading it back or the edit
  failing, then the next run finishing it; the notes rewritten byte for byte, CRLF too; and the real v1.9.139 JSON).
- **fafoaco.com/download** (the web worker's `downloadUrl`, `findDownload`) goes to the newest release's
  `FAFO-Windows-<version>.zip` when it has one, found without GitHub's API (60 unauthenticated requests an hour per address,
  shared with every worker on Cloudflare's): where github.com sends `releases/latest/download/FAFO-Windows.zip` must be
  exactly this repo's `releases/download/v<X.Y.Z>/FAFO-Windows.zip`, then a `HEAD` of the versioned zip, 3 seconds in all;
  anything else, a 404, an error or a timeout gives the plain link (`DOWNLOAD_URL`). An answer is kept 10 minutes when found
  and 1 minute when not, per worker instance, and requests meanwhile share one lookup (`RELEASES_URL`, `DOWNLOAD_FOUND_MS`,
  `DOWNLOAD_MISS_MS` and `DOWNLOAD_TIMEOUT_MS` in the environment are for `web-worker/test/e2e.mjs`).
- FAFO's own buttons open it from page 1.9.146 (below).

`licenses.json` goes live as soon as it's on `main`. So does a new app version:
the desktop wrapper checks
`raw.githubusercontent.com/dolamv-coder/profile-vault-updates/main/update.json`
(its `update-config.json`; users can point it elsewhere under Settings → Updates),
the web version reads `web-update.json` beside it, and the publish Action below
updates both as soon as a new page and its notes reach `main` (only
`web-update.json` while `channels.json` pauses desktop updates).

## Releases

One commit per release, titled `Release X.Y.Z`, updates `web-update.json` (the web version) and `update.json`
(installed apps). While `channels.json` says `"desktop": "paused"` (it did from 2026-10-11 to 2026-10-15) it updates
`web-update.json` only and is titled `Release X.Y.Z (web only)`; set back to `"follow"`, the next run brings installed
apps up to the newest page (`Release X.Y.Z (installed apps)`, or `Release X.Y.Z` when the web version gets it too), with
that page's notes, so write them for desktop users catching up. The "Publish Orbit update" Action
(`.github/workflows/publish-update.yml`) makes it:

1. Copy the latest `index-*.html` to `index-X.Y.Z.html` and make the change.
2. Add `release-notes/X.Y.Z.txt`: a sentence or two for the app's update notice.
   Customers read it, so write it for them. It's shown as one paragraph (line breaks become spaces), and keep it under
   600 characters: a desktop app that installs an update by itself (1.9.100) keeps only the first 600 for its lock
   screen's "Updated to version X" (`AUTO_UPD_LAST`'s `notes`), cutting a longer one mid-word. The web version shows none.
3. Merge both into `main`. The Action signs the feeds over the committed
   page with the `UPDATE_SIGNING_KEY` secret, checks the signature against the
   key built into the app, commits them as `Release X.Y.Z`, and waits until
   raw.githubusercontent.com serves them (and app.fafoaco.com answers the new
   version, a warning only). Apps check at startup and every 6
   hours (the page every 30 minutes too), and install it when they restart,
   which from 1.9.100 FAFO does by itself once it's locked and no one is at the
   computer (1.9.100 below). It first waits for the newest
   "Deploy license worker" run on `main` and doesn't publish unless that
   succeeded, since a page may need a worker change merged with it or before it.

**So merging a new page with its notes ships it to the web version, and to every installed app unless desktop
updates are paused.** Pull requests that touch pages, notes, either feed, `channels.json` or the web worker's
`wrangler.toml` run the same checks without the key (and the publisher's tests,
`.github/scripts/publish-update.test.mjs`). The Action fails instead of publishing when a page newer than a feed has
no notes, and when a page either feed points to was changed or removed after release (apps would refuse it), a paused
`update.json`'s included: put changes in a new version instead. It can also be run by
hand from the Actions tab, optionally for one version. Don't edit `sha256` or
`signature` by hand: an unsigned or mis-signed update is rejected by every
installed app. A page that needs a newer desktop app can't go out this way: sign
it on the desktop with `--min-app` and `--installer-url` so older apps get a
download link instead (later versions keep those values).

The key must be an environment secret of the `release` environment, with
Deployment branches set to Selected branches with only `main` (Settings →
Environments; "Protected branches only" lets every branch in while none is
protected). The Action refuses to run if the key is also a repository secret or
other branches can use the environment. A required reviewer there would hold each release for one
click. Anyone who can change `main` or its workflows can ship an update, so keep
write access tight.

Publishing from the desktop still works, for example if the Action can't.
**Sign the bytes GitHub serves, not a Windows working copy.** Apps download
`index-X.Y.Z.html` from raw.githubusercontent.com and hash it as-is, and git
stores it with LF line endings. A clone on Windows with `core.autocrlf=true`
checks it out with CRLF, which hashes differently, so an `update.json` signed
over that copy is rejected by every app. Sign a copy taken from git instead:

    git show HEAD:index-X.Y.Z.html > /path/outside/repo/index-X.Y.Z.html
    node tools/release.mjs publish --version X.Y.Z --no-push \
      --html /path/outside/repo/index-X.Y.Z.html --notes "What changed"

(`tools/release.mjs` is the signing tool in the publisher's project folder.)
Copy its `release/update.json` here as both `update.json` and `web-update.json` and commit them as `Release X.Y.Z`.
**While `channels.json` pauses desktop updates, copy it to `web-update.json` only** (`Release X.Y.Z (web only)`) and
leave `update.json` exactly as it is: the checks refuse an `update.json` that isn't byte for byte the one
`channels.json` holds (its `feedSha256`). Before
pushing, check that the `sha256` matches
`git show HEAD:index-X.Y.Z.html | sha256sum`. After pushing, raw.githubusercontent.com
can keep serving the old `update.json` for about 5 minutes.

## Desktop app (`desktop/`)

The Windows app the page runs in. It provides `window.pvDesktop` (updates,
inbox sync, promo scanning, attention and focus). The original project folder
was lost; `desktop/` holds the code from the v1.9.49 download's
`resources/app.asar` and what came after. Changes there need a new download:
"Release desktop app" (`.github/workflows/desktop-release.yml`) tests and
builds `FAFO-Windows.zip` on pull requests, and publishes release
`v<desktop/package.json version>` when run by hand on main, once the page of
that version is out, with the zip as `FAFO-Windows-<version>.zip` (from 2026-11-13, so a download's file name says its
version) and as `FAFO-Windows.zip`, `Orbit-Windows.zip` and `ProfileVault-Windows.zip`; run by hand with `name_latest`
ticked, it only adds `FAFO-Windows-<version>.zip` to the latest release (GitHub Releases above). `pvDesktop.version` is
10 in the v1.9.49 download, 11
from the v1.9.61 download, 12 from the v1.9.76 download, the first that is
`FAFO.exe` (in `FAFO-win32-x64`; `build.mjs` renames the base's `Orbit.exe` and
writes FAFO into its version information), 13 from the v1.9.105 download
(`trashOrderMail`, for Orders → Delete canceled), 14 from the v1.9.136 download (`listSpam` and `spamToInbox`,
for Clean emails → Find in Spam; the owner asked for it, a new download, on 2026-11-05), and 15 from the v1.9.139 download
(`findOrderMail` and `forwardMail`, for Send to buyer's forwarded emails; the owner chose a forward to the buyer's own inbox,
a new download, on 2026-11-07). The v1.9.161 download (still 15: nothing new for pages) fixes Electron's "A JavaScript error
occurred in the main process … Uncaught Exception: Error: Socket timeout" box (the owner, 2026-12-02, with a screenshot: "im
getting more and more of this error"): imapflow reports a connection that stops answering mid-command (`socketTimeout`, 60
seconds) as an `error` event, which nothing listened for, so Node threw it in the main process. Every client now listens
(`client` in `imap-sync.js`, the only `new ImapFlow`; forwarding's nodemailer transport too), the call that was waiting fails
as before, and `friendlyError` words it "The mail server stopped answering partway through (a network hiccup or a busy
server). Try again in a moment.", which pages read as a network problem (`mailError`'s net), never an inbox's (no promise of
a retry: Test, Delete canceled's Trash and Find in Spam's Move show it as it is). Forwarding's pooled SMTP transport gets
`maxRequeues: 1` (`smtpOptions`): with none, a server that closes before its greeting made `forwardMail` requeue forever,
holding its inbox's lock (the review's find, older than this download). `main.js` adds a process
`uncaughtException` handler that only logs an error with a network code (`netError`, `NET_CODES`) and shows Electron's box for
anything else. `desktop/test/stall.test.cjs` (a pretend server that stops answering) shows the bug with a client that doesn't
listen and none with FAFO's. 16 from the v1.9.167 download (`findRaffleWins`, for Target Raffle; the owner said a new download
was OK): it reads, never changes (EXAMINE, BODY.PEEK), each inbox's main folder (Gmail's All Mail), Trash and Spam for Target's
"You were selected in the drawing!" emails by the rules the page sends (`RAFFLE_RULES`; its built-ins only for a rule missing or
refused), searching for wins only (`subject:(selected drawing)` on Gmail; SUBJECT `selected` plus the newest 200 of SINCE
elsewhere; a server that refuses SUBJECT gets the newest 3,000 of the look-back, `partial`) and never cutting a search's
matches at 3,000, in three stages (envelopes, headers, then new ones whole, 200 a call, 120
seconds), and returns each win's parts and the known ids it met with their folder and verification (`skipped`). Entities are
decoded with `he`, required lazily. The same download makes the HTML regexes that were quadratic linear (`productImages`,
`sync`, `scanPromos`, `mailText`, `forwardOf`: `stripTags`, `imgTags`, `dropScriptStyle`, `blockSpans`), so a hostile email
can't hold the main process (`linear-html.test.cjs`; its own commit). It keeps Profile Vault's data folder
and Windows app ID, and on its first start `shortcuts.js` replaces the Orbit
Start menu shortcut with FAFO and points desktop and pinned shortcuts to an
older `Orbit.exe` or `Profile Vault.exe` at it.
17 from the v1.9.178 download (Outlook OAuth; the owner, 2026-12-25: "Can you make it for both outlooks and stacked imap
bridge?"): an inbox whose cfg carries `authMethod:"oauth"` (a Client ID, refresh token, optional client secret and tenant,
no app password: `isOauth`) signs in with XOAUTH2 instead of a password. `imap-sync.js` trades the refresh token for a
short-lived access token at `login.microsoftonline.com/{tenant}/oauth2/v2.0/token` (`msAccessToken`, scope
`IMAP.AccessAsUser.All SMTP.Send offline_access`, cached per refresh token until shortly before it expires, so a run makes
one token call; `MS_TOKEN_URL` overrides the endpoint for tests, test-only), then builds imapflow's `auth` as `{user,
accessToken}` (`imapAuth`) and nodemailer's as `{type:"OAuth2", user, accessToken}` (`smtpAuth`), so the IMAP engine and
forwarding are otherwise unchanged (`forwardMail` mints the token once for both SMTP and IMAP). A refused or expired token
reads as the inbox's fault with its own words (`friendlyError`'s `oauth` branch, never the app-password advice); a token
endpoint it can't reach reads as this computer's network (`code:"NoConnection"`). `open` returns a stub whose `connect()`
rejects when the token can't be minted, so every caller's try/catch answers `{ok:false, error}` through `explain`. Stacked
(`imap.stacked.supply`) stays a plain app-password IMAP provider. `desktop/test/oauth.test.cjs` runs the exchange, cache,
tenant, the XOAUTH2 auth shapes, the error wording and the stub against a pretend Microsoft token endpoint; the live
XOAUTH2 handshake against real Outlook is the owner's own test (sample, made-up values only — never a real token or export
in this repo). The owner's account-manager export (Client ID, refresh token, client secret per account) has real
credentials, so it never enters the repo or a test.
Also in desktop 17 (the owner, 2026-12-25: "Do both"): **Connect Outlook account**'s device-code flow, polled directly (no
CORS limit on the desktop). `imap-sync.js` `deviceStart(o)` calls Microsoft's devicecode endpoint (`MS_DEVICE_SCOPE`:
offline_access + IMAP + SMTP; `o.msDeviceUrl`/`o.msTokenUrl` override the endpoints for tests) → `{ok, userCode,
verificationUri, deviceCode, interval, expiresIn, message}`; `devicePoll(o)` → `{status}` (ok with `refreshToken`, pending,
slow_down, expired, denied, connect, error). `main.js` `imap:device-start`/`imap:device-poll`, `preload.js`
`connectOutlookStart`/`connectOutlookPoll`. And the fix that makes OAuth sync actually reach `imap-sync` from the renderer:
`clean()` now carries `authMethod`, `clientId`, `refreshToken`, `clientSecret` and `tenant` (it dropped them before, so
`isOauth`/`msAccessToken` never saw them), and every IPC gate uses `haveCreds`/`credErr` (email + host + a password **or**
the OAuth Client ID and refresh token) in place of requiring a password, so an OAuth inbox is no longer rejected for having
none. `desktop/test/oauth.test.cjs` adds the device start/poll (code, pending→token, denied, expired, network, no Client ID).
18 from the v1.9.179 download (`imap-bridge.js`, for the IMAP bridge; the owner, 2026-12-26: "I need to be able to make FAFO
an inbox (imap) so that other bot can read the verification code that get sent into fafo"; their choices: the bot runs on the
same PC, FAFO is a live proxy to the real inbox, and all saved inboxes are exposed): a checkout bot on this PC reads
verification codes through FAFO over IMAP. FAFO is not itself the inbox — it's a **credential-swapping proxy**: it listens on
**127.0.0.1 only** (`net`), and on `LOGIN <email> <bridge password>` it checks the password (`safeEq`), finds the saved inbox
for that email, signs in to the real account (`tls` upstream, app password with a quoted `LOGIN`, or Outlook via
`AUTHENTICATE XOAUTH2` with a token from `imap._oauth.msAccessToken`), then relays IMAP both ways. It's **read-only**: the
bot's `SELECT` is forwarded as `EXAMINE`, and mailbox-changing commands (STORE, APPEND, COPY, MOVE, EXPUNGE, CREATE, DELETE,
RENAME, UID STORE/COPY/MOVE/EXPUNGE, …) are refused and never forwarded, with IMAP literals tracked so literal bytes are
never read as a command. `start({port, password, inboxes})`/`stop()`/`status()`/`test({email})`, run from `main.js`'s
`bridge:start`/`bridge:stop`/`bridge:status`/`bridge:test` (each inbox cleaned through `clean`, so only ones FAFO can sign in
to are served), exposed to the page as `pvDesktop.bridgeStart`/`bridgeStop`/`bridgeStatus`/`bridgeTest`; `app.on("will-quit")`
stops it. The real account's password/token never reaches the bot, and nothing is reachable from the network.
`desktop/test/imap-bridge.test.cjs` runs the proxy against a pretend upstream and bot: login proxying (password and XOAUTH2,
the bridge password swapped for the real one), the SELECT→EXAMINE rewrite, SEARCH/FETCH relay, that no mutation ever reaches
upstream, wrong-password and unknown-email refusals, a literal password, and Test-from-here. Page 1.9.179 below. Sample values
only — never a real token or password in the repo. The v1.9.179 download didn't open (the owner's screenshot, 2026-12-26:
"A JavaScript error occurred in the main process … Cannot find module './imap-bridge'"): `main.js` requires `./imap-bridge`,
but `imap-bridge.js` wasn't in `build.mjs`'s `APP_FILES`, so it was never packaged into `resources/app.asar`. The fixed
download is **v1.9.180** (still desktop 18: the app code is unchanged, only the packaging). `build.mjs` now runs
`checkBundledRequires` before packaging, and `desktop/test/bundle.test.cjs` checks the same thing, each failing when a
first-party `require("./x")` reachable from `main.js` or `preload.js` isn't in `APP_FILES`, so a forgotten module can't ship
again.
19 from the v1.9.186 download (`listCodesOn`/`listCodes`, for the Codes tab; the owner, 2026-12-29, with a screenshot of a
verification-codes dashboard: "can you make fafo read codes like this?"; their choice via a mockup they approved, Inbox +
Spam): it reads, never changes (EXAMINE, BODY.PEEK via the read-only lock), each saved inbox's main folder (INBOX) and, unless
`cfg.spam === false`, its Spam folder (`resolveFolder` → `\\Junk`), the newest mail `cfg.days` back (1–30, default 3, capped at
`CODE_LIST_MAX` 400 a folder), and returns each email's sender name and address, subject, folder (`inbox`|`spam`) and time
(`internalDate`), `partial` when there were more and `failed` for a Spam folder it couldn't read (an INBOX error throws, as the
other readers do). The page (`codeFromSubject`) pulls the code out of the subject, so what counts as a code can change with a
page update and needs no new download. `main.js`'s `imap:list-codes` cleans the cfg through `clean`/`haveCreds`/`credErr` and
bounds `days`/`spam`; `preload.js` exposes `pvDesktop.listCodes` and bumps the version to 19. `desktop/test` has no new file
(the reader lives in `imap-sync.js`, already bundled); `.github/scripts/codes.test.mjs` runs `listCodes` against a pretend IMAP
server and the page's Codes view in Chromium. Page 1.9.186 below. Sample mail only — never a real inbox's codes in the repo.
20 from the v1.9.187 download (`app-download.js`, for "download a newer desktop app if required"; the owner, 2026-12-29:
"Add a feature to download new desktop if required in Fafo"; their choices via mockups they approved: only when a feature
needs it, FAFO downloads the zip, banner + Settings). The page nudges when the running app is older than a feature needs
and, on this download, FAFO fetches the newest Windows zip itself: `main.js`'s `app:download` runs `appDownload.downloadApp`
(a new bundled module, in `build.mjs`'s `APP_FILES`, checked by `bundle.test.cjs`) which fetches `fafoaco.com/download`
following redirects, saves the versioned zip (`FAFO-Windows-<ver>.zip`, else `FAFO-Windows.zip`) to `app.getPath("downloads")`
without overwriting (` (1)`…), streams progress to the page (`app:download-progress`) and returns `{path, name, version}`;
`app:download-show` reveals it (`shell.showItemInFolder`). `preload.js` exposes `downloadApp`, `showDownload`,
`onAppDownloadProgress` and bumps the version to 20. Older apps (no `downloadApp`) and the web open the download page in the
browser instead. A failed or interrupted download drops its half-written file (so a corrupt zip is never left behind and retries don't pile
up). `desktop/test/app-download.test.cjs` runs the real module against a pretend server (redirect, progress, the saved file,
the name fallback, no-overwrite, a 500, and a truncated download leaving no partial file). Page 1.9.187 below. Sample bytes
only — no real download in the repo.

Email connections check the mail server's certificate before signing in. From
desktop 11 they also trust Windows' trusted root certificates (`trust.js`,
read with PowerShell at startup), like Chrome and Outlook, so antivirus email
scanning, VPNs and work networks that re-sign connections no longer stop sync.
A certificate error then adds what was seen: who issued the certificate, its
dates against the computer's clock, or another server's name. From page 1.9.61
`mailError` turns that into advice (`certAdvice`), says it isn't the
password, and offers older apps the new download.

Which emails Clean emails finds is decided there (`scanPromos`), so changing
detection used to need a new app download. From page 1.9.49 the page sends
`CLEAN_RULES` (regex sources for plain sales and survey senders) with each
scan. A wrapper with `pvDesktop.version` 10+ uses them in place of its
built-in copies, so those two rules can then change with a page update.
Older wrappers ignore them. The sale rule also decides when shipping words
("on the way", "arrived", "pick up") in a subject don't protect it, so a sale
event it doesn't name is kept like an order (Target Circle Deal Days was,
until 1.9.59). When `CLEAN_RULES` change, auto-clean looks back 30 days once
(`settings.autoClean.sweptRules`). Mail relayed by iCloud Hide My Email comes
from `<sender>_at_<domain, dots as underscores>_<code>_<code>@icloud.com` with
its unsubscribe headers stripped, so the wrapper takes it for personal mail.
From 1.9.60 the page adds `CLEAN_RELAYED` (relayed newsletter senders, by the
wrapper's own sender tests) to `surveyFrom`, since the wrapper hands survey
senders back without its subject check. The page then groups them by the real
sender (`relayedFrom`) and checks their subjects itself: `CLEAN_PROTECT` plus
`CLEAN_APP_PROTECT`, a copy of the wrapper's `PROTECT`. The page's `SPAM_KEEP`
is the wrapper's plus the order wording it lacks and, from 1.9.63, sign-in
codes in other words (Target's "Enter code 123456 to sign in…"), which "Clear
all of Spam" used to move to Trash. From 1.9.63 Clean emails tells a wrapper
older than 10, which ignores `CLEAN_RULES`, to get the new download
(`CLEAN_OLD_APP`). A page update reaches Clean emails only after Orbit
restarts: until then auto-clean keeps running the old page's rules, so a user
who never restarts still sees mail a newer page would clear.

## Web version and sync

`web-worker/` serves the newest released page to any browser: it reads
`web-update.json` (at most once a minute; `update.json` until 2026-10-11), downloads the page it names, and serves
it only if the SHA-256 matches and the signature checks out against the
publisher key built into the apps; otherwise it keeps the last good page. So a
release reaches the web the same way it reaches installed apps, and the
worker itself only changes for its own fixes ("Deploy web app",
`.github/workflows/deploy-web-app.yml`, on `web-worker/` changes to `main`).
Opening it needs no license key (`licenseGate` only runs in the desktop app; from 1.9.107 sending slots to the seller
uses the vault's, below, as getting the seller's orders does from 1.9.115; from 1.9.109 a browser with no vault opens on
Continue with Discord, with Use this browser only),
and email sync and Clean emails stay in the desktop app.

**The web version follows releases again from 1.9.106** (the owner's request, 2026-10-10: "add the web base project into
this update"). From 2026-10-01 it was paused at 1.9.67, at the owner's request, until one big update: `web-worker/wrangler.toml`'s
`UPDATE_URL` pointed at `update.json` in the "Release 1.9.67" commit, and pages in the meantime kept new data where 1.9.67 would
sync it as it was (new fields on existing items, new shared settings such as `genDrafts`, `loginGroups`, `itemPics`,
`canceledGone`) and added no top-level vault keys or store modes, which a 1.9.67 device would have undone. That's why the notes
from 1.9.68 to 1.9.105 say "the paused web version is unaffected". From 1.9.106 `UPDATE_URL` was main's `update.json`
again, and since 2026-10-11 it's main's `web-update.json`, so a browser gets each release when it opens or reloads the page,
also while desktop updates are paused. A tab left open on an older page keeps running it until reloaded, like a
desktop app that hasn't restarted, so a release that adds top-level vault keys or store modes still has to expect older
devices syncing for a while.

**Desktop updates were paused from 2026-10-11 to 2026-10-15** (the owner's request; `channels.json`): installed apps
stayed on 1.9.112 while the web version got each release from `web-update.json`, and 1.9.126 brought them up again (the
owner: "Sync up desktop and website"). A desktop installs it only when it restarts (by itself once it's locked and no one
is at the computer, 1.9.100), so for a while some still run 1.9.112 and sync the same vault as newer pages: keep to the
rule pages kept during the pause, new data where 1.9.112 syncs it as it is (new fields on existing items, new shared
settings) and no new top-level vault keys or store modes, which a 1.9.112 device would undo.

From 1.9.71, **Generate** (sidebar, under Cards) makes profiles in bulk: one address, a name prefix
(`<name> #n`, numbered after the highest in use), how many, and pasted emails (the first word of each
line, so `email:password` works). Each draft gets the address, a random name (`GEN_FEMALE`/`GEN_MALE`,
`GEN_LAST`), a random phone number with one of the state's area codes (`GEN_AREA`) and the next email.
The drafts are edited one by one (to jig the address), then imported into Profiles on the stores picked
then, each with an address of its own, billing the same, no card, and store logins linked by email
(`linkByEmail`). Because of the pause, drafts aren't a vault list: they're the shared setting
`genDrafts` (`{id: draft}`), which 1.9.67 keeps and syncs as it is, and which merges per draft. They can
move to a list of their own in the big update.

From 1.9.72, right-clicking a profile (or touch and hold, or Shift+F10) opens its menu, and on one of
several selected profiles the menu acts on all of them: Move to group, Export, Delete. (1.9.72 also had
Mass edit there, with `{jig}`-style expressions; the owner wanted profiles left alone once they're done,
so 1.9.73 moved it to Generate and dropped the expressions.)

From 1.9.73, **Jig and Mass edit** are on the Generate page, for drafts: right-click a draft (or the
selection bar) for Mass edit, Jig addresses, Import and Delete. Jig must stay simple, since stores cancel
orders to addresses that look made up (the owner's rule), so it only writes an address the ways USPS reads
as the same address (Publication 28, which USPS's own lookup follows; its site is blocked from Claude's
environment, so the rules came from public copies of its tables). `jigChoices` works on parts (line 1,
line 2, city, ZIP) and uses, in order: the usual spellings, fewest changes first (a direction N, N.,
North; the street type's USPS standard abbreviation Dr, Dr., Drive, or Way/Wy; the unit Apt 4, Apt #4,
`# 4` as USPS writes it, on line 1 or line 2; Saint/St/St., Fort/Ft, Mount/Mt in the city; the ZIP with or
without its ZIP+4), then the address as it was, then a numbered street written out (18th/Eighteenth, 21st/
Twenty First; USPS treats them as one street unless an area has both), then the other spellings USPS lists
for street types (`JIG_C1`, Appendix C1: Str, Strt, Avn, Drv… they look like typos; the owner wanted to
test them), and last a dot inside a street-name word ("Or.chard"), which USPS's rules don't cover and works
some of the time. Never letters in front. `jigAssign` gives each draft an address no other draft or saved
address has (`jigTaken`); ones with no way left keep theirs and are counted, as are those that needed
the later tiers (`jigNotes`). A draft keeps a ZIP+4 Jig left off in `zip4`, so Jig can put it back.
Jig addresses applies at once with Undo; Mass edit (`openDraftMassEdit`, `dmPlan`) shows every draft as
it will be before Change, with Jig on each address line, City and ZIP, and New random names and numbers,
as boxes instead of codes. The draft editor has the same Jig links (`jigNext`). Drafts only gain the
`zip4` field, so the paused web version is unaffected.

From 1.9.74 one profile can be jigged on Profiles too (never several at once: the owner keeps bulk Jig on
Generate): Jig address in its ⋯ and right-click menu (`jigProfile`, with Undo), and in the profile editor
Jig links on the shipping address's Address 1 and 2, City and ZIP plus Jig all beside Standardize
(`data-pe-jig`, `jigOneAddr`). A jigged address mustn't match any saved address or draft (`jigTakenAll`),
and a copy is made when other profiles share it. Billing never gets jigged: a profile billing to its
shipping address keeps the address as it was as billing (`billSame` off, the old address as `billId`),
since the bank checks it against the card. At the owner's request the Shipping address section says not
to jig a billing address unless the card is a virtual credit card.

From 1.9.75 each draft keeps the address typed in the Generate window (`billTo`, a draft field). Jig never
changes it; a street, city, state or ZIP typed in Mass edit is a correction and changes it too. Import asks
which billing address the profiles get (`planDraftImport(ids, picked, bill)`): the typed address, for
regular cards and picked by default (each jigged profile gets it as a billing address with its own name,
`billSame` off), or the jigged shipping address, for virtual cards (`billSame` on, as before). The last
choice is the shared setting `genBill`. Drafts made before 1.9.75 have no `billTo` and bill to their
shipping address; the Import window counts them.

From 1.9.76 the app is called **FAFO** (the owner's choice, in capitals), everywhere a person reads it: the
window title, every message, the Discord messages and pages from the license worker, the share image's footer,
and files it saves (`fafo-backup-<date>.json`, `fafo-template.csv`). The name itself (`.wordmark`) is in
Bruno Ace SC, loaded from Google Fonts with only its letters (`text=FAFO`), at 59px on the lock and license
screens and 30px in the top bar (times `--fs`), the same in every theme. Messages that name the app's file
say `FAFO.exe` on desktop 12 and `Orbit.exe` on older downloads (`DESK_EXE`); download links point at
`FAFO-Windows.zip`; Import still says it reads Orbit exports. Still Orbit, on purpose: the web version
(paused at 1.9.67), the relay's phone page (not in this repo), every storage key, sync format (`orbit-sync…`,
`orbit-cmd`) and worker name or address, the hidden "Profile Vault" username for password managers, and the
Actions' names ("Publish Orbit update").

From 1.9.77, **Duplicate** on the Generate page (selection bar and right-click menu, `openDraftDuplicate`,
`dupPlan`) adds drafts like the ones picked: How many (one of each picked to start; more goes round them in the
order shown), each numbered after the highest `<name> #n` in use for its name (drafts and profiles,
`genNextNumber`), so Target #1–#10 give Target #11 on. A copy keeps its draft's name, group, address, `zip4`
and `billTo`, never its email; Jig each address (on) gives every copy its own spelling (`jigAssign` against all
drafts and saved addresses), New random phone numbers (on) uses the state's area codes, New random names is
off, and pasted emails go one each. The new drafts come selected, with Undo. They're ordinary entries in
`genDrafts`, so the paused web version is unaffected.

From 1.9.78 a red icon (`issueIcon`) by the name of a profile (every layout) or draft says it couldn't check
out as it is; hovering, focusing or tapping it shows what's wrong, one line per part (a floating `.issue-tip`).
`profileProblems` makes the profile editor's own checks: shipping and billing addresses (`addrProblems`), the
card (`cardProblems`: missing, `validateCard`, expiry, CVV, name on card), the email (none needed when every
store is on Use Assigned Account; otherwise a store login's email, the 1.9.66 rule), the phone, and each store's
login or Pokémon Center checkout email. `draftProblems` checks a draft's name, address, email and phone. Mass
edit's Email is a box of emails, one per draft in the order shown (`dmPlan`): fewer leaves the drafts after
them out of the whole edit, more makes new drafts for the rest (copies from `dupPlan`, jigged, new numbers)
that get the edit too, and both ask first (`confirmDialog`, which now takes a `cancel` label).

From 1.9.79 a profile's name comes first on Profiles, before its group tag (which used to squeeze it to a
letter or two in Compact and the List). On a card (`slipTitleHTML`, `.slip-title`) the name takes up to two lines
(its text is in `.sn-t` inside the button, as Electron 33 may not clamp a button's own lines), the group moves
under it when both don't fit on one line, and the checkbox, problem icon and buttons line up with its first line.
The icon and the name stay together (`.slip-nm`). In the List the Name column is wider (20%), and the group gets
shorter, then goes onto a hidden second line (`.pl-name` wraps and clips), before the name is cut; hovering the
name shows its group. Generate's Profile column is 19%. Tests that find a card's name button by its exact text
need `:has-text` or a `hasText` regex now, since the text is in the span.

From 1.9.80 Jig is for **Target or Pokémon Center** (the shared setting `jigFor`; the choice is on the Generate page,
in the draft and profile editors and in Mass edit, and Jig's buttons and menus name it). Target is the USPS-spelling
Jig above. Pokémon Center (`pkcAssign`) follows the owner's notes on the Mega Evolution drop (18 orders, none
canceled): each draft at one building gets a line 2 of its own, a unit the building doesn't have (`PKC_MADE`: Ste,
#fl, Bldg, Ofc, Suite, Dept or Ste. with a letter, Spc, Apt, with a new number each time), a bare number on line 1,
or no unit with the street type the other way. A building with a real apartment keeps its number and only the word
before it changes (`pkcRealUnit`), so the package still gets there. Up to five per address went through; more get
a warning (`pkcCrowded`, counting every draft there). A name already on the street (other drafts', and other
profiles' shipping addresses: `pkcNamesTaken`) gets a letter doubled so it reads the same (`pkcNameForms`: a
consonant between vowels, e or o away from other vowels, an e or h where names have one), the last name and the
first name taking turns, and both only once those run out. Each draft remembers what that Jig changed (`d.pkc`: the
lines and name it wrote, and what they were), and `pkcBase` gives those back while the draft still shows them: so
jigging again, the editors and Duplicate start from the building, and Import bills to the real name and (for a
draft with no typed address) the address before the Jig. One profile (menu, editor) gets a unit, and a doubled
letter when its name is on the street; billing keeps the address and name as they were. Drafts only gain `pkc` and
settings `jigFor`, so the paused web version is unaffected. Clicks on `data-act="jig-for"` are handled inside
layers too (the global handler skips other layer clicks).

From 1.9.81 Room (1–40) is one of Jig for Pokémon Center's made-up units (`PKC_MADE`), and `Room n` one of the
words for a real unit's number. Line 1 still only reads Apt, Unit, Ste, Suite or # at its end as a unit
(`JIG_UNIT_AT_END`, shared with Target's Jig), so Room, like Bldg or Spc, counts as a unit on line 2.

From 1.9.82 Import cards takes a CSV file (Choose a CSV file beside the Cards box, or dropped on it) into its box;
`readTextFile` reads UTF-8, or Windows-1252 for Excel's plain CSV. A list whose first line names its columns, comma
or tab separated, is read by those names (`parseCardTable`, `cardColumn`: Import profiles' card names `C_AL` plus
`CARD_COL_AL`). Before, a separate year column was taken as the CVV. FAFO's own Export cards (`CARD_CSV_COLS`) comes
back as it went out: Category Virtual or Physical, Provider by name (`vcProviderOf`), Provider Card, Website, Notes'
`Limit …`, and Target RedCard in Card Type. A rounded card number (4.24242E+15) is skipped and said, a CVV gets back
the leading zeros a spreadsheet drops, `="…"` cells read as text, and Card State's closed cards are skipped. The
summary names columns with values that no card took. Lines without column names are read as before
(`parseCardLines`). Cards gain no fields, so the paused web version is unaffected.

From 1.9.83 FAFO gets through networks that block `raw.githubusercontent.com` (the owner's did: security filters in
routers, internet providers' apps and antivirus often block it, since anyone can host files there). The license
worker serves a copy fetched from GitHub there: `GET /mirror/update.json`, `/mirror/index-X.Y.Z.html` and
`/mirror/licenses.json`, only those names from this repo's main branch, never with the request's query; pages are
kept a day and go out as `text/plain` with `nosniff`, the JSON a minute. Everything in them is signed, so the copy
can't change anything. `licFetch` tries GitHub, then the copy, for hand-made keys (a copy whose signature fails moves
on too). A failed update check on the built-in address with a `net::ERR_…` error tries once more through the copy
(`updViaMirror`: `setUpdateSource(UPDATE_MIRROR)`, check, then back to the built-in address unless another was saved
meanwhile), whether the user clicked Check for updates or a check ran on its own (those at most every 20 minutes);
an update address of the user's own is left alone. `updErrorText` puts update errors in words, with Chromium's code
at the end. Older pages that are blocked can get 1.9.83 by pasting `…/mirror/update.json` into Settings → Updates →
Update address once.

From 1.9.84 **Edit names** in the Cards selection bar (`openCardNames`, `cardNamesPlan`) changes the name on every
selected card at once: the first and the last name each stay as they are on each card unless ticked, then they're
what's typed or New random first (or last) names, each card its own (`genName`; Shuffle rolls again). A name splits
at its last word (`cardNameParts`: Mary Ann | Smith). A card named in capitals gets capitals; one with no name follows
most of the others, and the preview says when a card would end up with one name. Change has Undo. Generate's Mass
edit has New random first names and New random last names as two modes (`rfirst`, `rlast`) where 1.9.73–1.9.83 had
one (`names`) for both; each list is rolled once per set of drafts and avoids another draft's full name. Cards and
drafts gain no fields, so the paused web version is unaffected.

From 1.9.85 Shift+click (or Shift+Space) on a row's tick on Profiles (every layout), Cards and Generate gives every
row between it and the last one clicked, in the order shown, the same tick (`selRange`, `SEL_LAST`, by the order of
`#main input[data-act=…]`), as Orders already did (`UI.orderLast`). The text selection a Shift+click makes is cleared.

From 1.9.86 a card has a note (`c.note`, up to 200 characters): the Cards list's Note column edits it in place
(`cardNoteBtn`, `editCardNote`; an empty one says Add a note on hover), the card editor has a Note field, and card tiles
show it. Export cards writes it in Notes before a virtual card's limit (`note; Limit …`) and Import cards splits them
back. Searching Cards needs every word typed to match (`cardMatches`): digits match any part of the number or the expiry
(07/31), words the nickname, name on card, note, brand, group, virtual card details and the names of the profiles using
it. Ctrl+F goes to the search box in the desktop app. Put in profiles can go to Profiles I pick (a list to search and
tick, Shift+click for a range). Import drafts to profiles has a third billing choice, A different billing address
(`planDraftImport(ids, picked, bill, other)` with `bill` `"other"`), typed or started from a saved address, which every
profile gets with its own name; the last one used is the shared setting `genBillAddr`. In the profile editor a store
with more than six logins has a search box over them (`loginFind`: a single match is picked, Enter picks the first), the
Name on card field only shows for a card named other than the shipping name (no checkbox: Different name on card, in the
Payment heading, shows it; a card named in capitals keeps capitals, `capsLike`), and there's no Email box (the owner's
request). The profile's email follows its stores
(`emailToSave`): its store login's (the one it had, when its logins use different emails and it's one of them), or
Pokémon Center's checkout email with no login, or none on Use Assigned Account. A store waiting for a login still gets
the saved login with the profile's email, and a profile needs a store to save. Cards gain `note` and settings
`genBillAddr`, so the paused web version is unaffected.

From 1.9.87 Submit sends each store's slots as an AYCD profile list too (`slotsFiles` adds `kind: "aycd"` after each
store's CSV, `slotAycd` per row): the account the slot checks out with (`slotEmail`, as in the CSV) on both addresses,
the state and country written out (`aycdCountry`, `aycdState`, which Export → AYCD JSON shares), the card's own name,
and `matchNameOnCardAndAddress` true when that's the billing name. The worker posts it as `…-<store>-aycd.json`.

From 1.9.88 Ungrouped (in the Profiles and Cards sidebars, and Cards' chip) has the group menu too, with only Rename
(`nameUngrouped`, the owner's request): the name becomes a real group holding every profile or card that had none
(their `groupId`), shown in its place, with Undo. A name already in use, or Ungrouped itself, is refused, and ones
added later without a group show under Ungrouped again. `promptDialog` takes a `hint` and clears its error as you type.

From 1.9.89 right-clicking a store login (any layout; or touch and hold it, or Shift+F10 on one of its buttons) opens its
menu (`data-lmenu`, `loginContextMenu`, the owner's request): Rename (its label, the name under the store; empty removes
it, `renameLogin`), Copy password, Edit and Delete (`deleteLogin`, which its Delete button uses too). Any scroll closes a
menu, so tests that right-click scroll the item into view and let it settle first.

From 1.9.90 **Mass edit** is back on Profiles (the owner's request; 1.9.73 had moved it to Generate): right-click one of
several selected profiles, or Mass edit on the selection bar (`openProfileMassEdit`, `pmPlan`, `pmApply`, `pmUndo`). As on
Generate, each ticked field goes onto every selected profile, the window shows every profile as it will be (columns only
for what changes), and Change has Undo. Fields: Group, Profile name (numbered in the order shown, after the highest
`<name> #n` in use: `genNextNumber` now skips the selected profiles too), Phone (or Random, by state), Size, Only one
checkout, Stores (add, in Store login or Use Assigned Account, which also switches a store a profile has; remove; a
profile can't be left with none), the shipping name (or New random first or last names) and address, and Bills to
(their shipping address, or one typed address in each profile's own name). No Jig (bulk Jig stays on Generate) and no
Email: the email follows the stores (`pmEmail`, as `emailToSave`). A card in the old shipping name takes the new one
(`capsLike`) when every profile using it goes the same way, and a billing address of its own in that name does too.
Addresses go through `resolveAddr`, so one shared with unselected profiles gets a copy. Pokémon Center's mark is a
Pokéball (`pokeballSVG`, `isPokemonCenter`; `drawPokeball` in the share image), in its pills and lists and its store
filter chip; the relay's phone page still shows PC. Settings → Accounts to assign gains Remove accounts (the worker
section above). Profiles gain no fields, so the paused web version is unaffected.

From 1.9.91 Submit shows whether the seller has approved each batch sent to their channel (the worker section above):
**Pending approval** with a clock (`.pill-wait`), then **Success** with a check, also counted in the store's chips and
the Submitted stat (`subState`). The channel gets each store's AYCD list and logins only, and the app says "AYCD files".
Submitted slots (`subs` entries) gain `batch` and `okAt`, which the paused web version keeps and shows as Submitted.

From 1.9.92 a batch the seller declines (the worker section above) shows **Declined** with an x (`.pill-no`, `declinedAt`,
`subState` "no"), counted in the store's chips and the Submitted stat, with a note in the store and a message. Switching a
declined slot off (or Deselect all, or swapping it out at the cap) clears it without asking and without a `/pull`
(`clearDeclined`; `pullSlots` never tells the seller about one), and switched on again it goes out in a new batch. Clean
emails also catches mail from senders named for a sale event (`CLEAN_SALE_FROM`: "Deal Days", "Circle Week"), the owner's
screenshot of a dozen "Target Circle Deal Days is here 🔥" at once: copies from ordinary-looking addresses with no
newsletter headers reached the Inbox unfound (Spam already cleared them). It goes to the desktop app in `surveyFrom`,
which it tests against the sender's name too and hands back whatever the subject says, so `applyCleanSafety` gives those
the app's subject check (`CLEAN_APP_PROTECT`) like relayed mail; the new `CLEAN_RULES_KEY` makes auto-clean look back 30
days once. `subs` entries gain `declinedAt`, so the paused web version is unaffected.

From 1.9.93 Store logins can be selected as on Cards (the owner's request): a tick on each login in every layout
(`login-sel`, `loginPick`), Select all, and Shift+click for a range (`selRange`). The selection bar and the right-click
menu on one of several selected (`loginContextMenu`) then move them to a group, edit them or delete them. Logins have groups:
chips above the list, the sidebar under Store logins, a Group column in the List once there are groups, and a Group
field in the login editor. The group menu (`groupKind("login")`, whose `add`/`remove` the other kinds now have too) renames
or deletes one, with no Duplicate since a store takes each account once. While the web version is paused, groups are the
shared setting `loginGroups` (`{id: {id, name}}`, merged per group like `genDrafts`), and a login's group is its `groupId`.
Edit (`openLoginMassEdit`, `lmPlan`, `lmApply`, `lmUndo`) sets the group, name, password or inbox of every selected login,
shows each as it will be, and has Undo. Delete (`deleteLogins`) takes them off their profiles, also with Undo.
Clean emails also clears forwarded store newsletters. The desktop app reads the start of a forward whose subject isn't a
sale, to protect forwarded orders, and Target's Magnolia newsletter came in a version opening "And... Wrangler's new drop
has arrived", which it kept in the Inbox and in Spam (the owner's screenshots). `CLEAN_STORE_FROM` (a store's newsletter
address: a marketing subdomain of a store the app knows, so not `orders@oe.target.com`) goes in `surveyFrom`, so the app
hands that mail back, forwarded or not, and `applyCleanSafety` checks its original subject, with `CLEAN_APP_PROTECT` too.
"Alert" no longer protects a plain sale (`CLEAN_WEAK`, for KOHL'S DEAL DAYS ALERT). Auto-clean's folders are its own
setting (`autoClean.folder`, the Folders menu in its box, `AUTO_FOLDERS`). Until 1.9.93 the Folder menu above the scan set
them too, so a Spam only scan left the owner's Inbox uncleaned. Changing them looks back 30 days on the next run.
Logins gain `groupId` and settings gain `loginGroups`, so the paused web version is unaffected.

From 1.9.94 the store pickers offer only Pokémon Center and Target (`PICK_STORES`, the owner's request: "remove other
retailers except Pokémon Center and Target"; Costco is back from 1.9.148, on a store login only: below), with no Another
store (`storePillsHTML` shows it only with `allowNew`, which nothing passes). `STORES` keeps the rest for what's already
saved: an item's own stores still show in its picker (`extra`, and they stay offered while its editor is open, so one taken
off can go back on), Mass edit's Remove offers the stores the selected profiles have, Put in profiles' Limit to a store the
stores profiles use, and the filters on Profiles, Orders and Submit list every store the data uses (`allStoreOptions`).
Target's mark is its red bullseye (`bullseyeSVG`, `isTarget`; `drawBullseye` in the share image), as Pokémon Center's is a
Pokéball: the owner's request, where it was a red tile with a T. The relay's phone page still shows T. Nothing gains a
field, so the paused web version is unaffected.

From 1.9.95 selected store logins can be copied (the owner's request): the right-click menu on one of several selected
and the selection bar's Copy (`logins-copy`) offer Copy N emails and Copy N email:password (`loginCopyItems`,
`copyLogins`), one per line (CRLF) in the order the list shows them, then any selected that the search or group hides
(`loginsInOrder`); the toast counts any without a password. One login's menu has Copy email and, when it has a
password, Copy email:password. Nothing gains a field, so the paused web version is unaffected.

From 1.9.96 each profile is for **one store**, Target or Pokémon Center, with its own shipping and billing address (the
owner's choice: "each retailer should have its own billing and shipping"). For the other store there's **Duplicate**: its
button, the ⋯ menu and right-click offer Duplicate for Target and Duplicate for Pokémon Center (`dupMenuItems`, with the
store marks `openMenu` now takes as `mark`; `copyProfile(p, k, names)`, `duplicateProfile` with Undo). A copy for the other
store keeps the name exactly unless a profile on that store has it, since the license worker pairs a buyer's Target and
Pokémon Center profiles by name (`reuseAccount`): a Pokémon Center slot on Use Assigned Account gets the account its Target
slot got. Names are unique store by store (`nameOnStore`); renaming one of a pair (`twinsOf`) asks whether to rename both
(`confirmDialog` now resolves `false` for its cancel button and `null` when closed), and Mass edit numbers a pair together.
The editor's Store pills pick one store (`setStore`, no ×), and a profile can't move off a store while its slot there is on
or submitted (in Mass edit too, whose Add and Remove became one Store row). Store logins never add a store (`linkLogin`
returns false), the login editor lists only the profiles on its store, and Import accounts says which accounts only match a
profile on another store. Imports make one profile per store: one in a file on several stores becomes one for each
(`planImport(flat, picked)`, which also takes the stores picked for rows that name none, and skips one already here by name,
store, address and card), a submitted slot keeps only its store (`slotFlat`, codes and the inbox), and Generate's Import
makes one profile per draft per store picked. Put in profiles gives a pair the same card, and Duplicate on a group gives a
pair's copies one new name between them. Every profile has addresses of its
own: `resolveAddr` never takes another profile's address (no match by content any more), Fill copies one, and Duplicate and
imports make copies. A vault from before, and whatever an older device or the paused web version syncs in, is put right by
`oneStorePass` (between `ONE-STORE-START` and `ONE-STORE-END`; `.github/scripts/one-store.test.mjs` tests it on pull
requests), run after every merge with the online copy and once after unlocking: at unlock with sync off, and with sync on
after the first sync round (`SYNC.oneStoreDue`), so the device catches up first. Split before that, its out-of-date copy
would count as its own edits, made then, and undo what other devices changed or deleted meanwhile.
If that round can't merge (offline, an error), or nothing has after 10 seconds, it splits the copy it has (`oneStoreLate`),
as it does before a profile on several stores is edited, duplicated or mass edited (`splitNow`); a device that updates
while offline can then still undo another device's change to a profile it split. The pass works on a person's profiles,
those with the same name: each keeps a store (a copy the pass made the one its id names, a profile on one store that one,
the rest the first of Target, Pokémon Center and the others that no other keeps), and each other store goes back to the one
that keeps it, filling in only a missing login or checkout email, unless both have that slot switched on (two slots need two
profiles), or else to a copy with the id `<id>.<store>` (`.o` + a hash for a typed store, then `.2`… if taken), taking that
store's switched-on slot, `subs` mark, last batch, pulls and checkouts with it. A slot left under a profile's old store goes
to the same person's profile on it. An address two profiles use goes, for every one but the lowest profile id, to a copy
with the id `a` + `syncHash(address id + "|" + profile id)`, numbered when a profile uses that one (an unused one from
before gets the address as it is now). `syncAdopt` no longer drops a submitted mark whose slot isn't on: `syncTrim` does,
after the pass has moved any a 1.9.95 device submitted under a profile's old store. Every id comes from the data, so
devices that split the same vault agree, and a second run changes nothing. The first split is noted in the shared setting
`storeSplit` (`{at, n, addrs}`) for a note on Profiles until Got it (`_storeSplitSeen`, kept per device). The store's mark shows by each profile's name (`slipStoreHTML`). Profiles gain no fields
and there's no new list, so the paused web version is unaffected; it can still put two stores on a profile or link an
address, which the next 1.9.96 sync puts right (sent in the same round, and then nothing more to send).

From 1.9.97 the store chips on Profiles count the profiles shown before a store is picked: those in the group picked that
match the search (`profilesInView`, which `visibleProfiles` narrows to the store; the owner's request: a group's Pokémon
Center chip counted every group's profiles there). Each store any profile is on keeps its chip, at 0 where the group has
none, and picking one there says which stores the group's profiles are on, with Show all stores, where it said the group
was empty. Nothing gains a field, so the paused web version is unaffected.

From 1.9.98 slots that an app before 1.9.91 sent through the worker after approvals began show the seller's decision too
(the owner's report: a buyer's slots said Submitted while their batch waited for approval). Those apps didn't keep the
batch id they sent, so `adoptBatches` (run by `refreshApprovals`) asks `GET /submissions/batches?since=&until=` (license
Bearer: that license's batches, each with `at`, `slots`, the sender's `name`, `status` and `decided`, and the worker's
`now`) and gives each such send (its `subs` entries share `at`; `to` `"CSV"`, from `APPROVALS_FROM` on) the batch sent
under its `from` name, with room for its slots, nearest in time once the computer's clock is set against `now`, and later
than the batch the send before it got, never one a `subs` entry already has. It then shows Pending approval, Success or
Declined like any other. A send with none is marked `noBatch` (Submitted, with a tooltip saying why) and isn't asked
about again. `subs` entries gain `noBatch`, so the paused web version is unaffected.

From 1.9.99 Submit tells the license worker which of the buyer's slots are still out on each store it asks accounts for
(`slotsOut`: `active` {storeKey: [profile names]} with `/submissions`, leaving out declined ones), so a slot on Use
Assigned Account that was switched off and sent again gets back the account it had (the worker section above; the
owner's report: a buyer's re-sent Target slots got no accounts, and so no logins file, once the license reached its
limit). Nothing gains a field, so the paused web version is unaffected.

From 1.9.100 FAFO restarts into a downloaded update by itself (the owner's request: an update only installs on a restart,
so buyers kept sending slots from FAFOs several versions old). It does so on the lock screen with no password typed and no
click or key in FAFO for 2 minutes (so also once auto-lock has locked it), or, with auto-lock off (Never), unlocked after
15 minutes without one, unless that FAFO sends order alerts for buyers, which needs it unlocked. Either way never while a
window is open, something typed outside one is unsaved (`typedUnsaved`), email syncs or cleans, the vault syncs or a
request is under way (`NET_OPEN`: the desktop page counts its `fetch`es, ignoring any over 2 minutes old), and only once
the computer has been idle that long too, or its screen is locked (`IdleDetector`, which Electron allows without asking;
where it can't be read, FAFO's own idle time decides). `autoUpdateTick` (every 30 seconds) asks the desktop app
(`updateInfo`) whether a newer version is ready, checks `autoUpdBlock` (which names what's holding it back), lets a save
under way finish, writes `pv-upd-auto-last` ({v, from, at, notes, locked}), gives it 1.5 seconds to reach the disk (and
backs out if someone came back meanwhile), then calls `restartToUpdate`. That record allows each version one try, and one
try every 30 minutes, so an update that doesn't load (the desktop app then starts its own page, which still calls it
ready) can't restart FAFO over and over; and the lock screen after the restart says "Updated to version X while FAFO
wasn't in use" with its notes (`#lock-done`, `paintAutoUpdated`) until it's unlocked (`seen`). Settings → Updates has
Install updates on their own, per computer (`pv-upd-auto` in localStorage, which the lock screen can read). It was tested
in the desktop app itself (Electron 33 under Xvfb, a signed test update from a local server): the restart, the record
surviving `app.exit`, and no loop when a damaged download falls back. The vault doesn't change, so the paused web version
is unaffected.

From 1.9.101 the app says the seller's channel gets **AYCD and Shikari files** (the worker section above: a Shikari CSV
per store since 2026-10-09), on the Submit page and window, in Send somewhere else, in the seller's Discord note and on the
assigned accounts' notes (their email goes in the slot's Shikari row too); the Send accounts window says one person gets
20 at most (`ASSIGNED_LIMIT` since 2026-10-07; it said 10). Nothing gains a field, so the paused web version is unaffected.

From 1.9.102 Settings → Accounts to assign has **See my list** (the owner's request: "how can I see what's on the list?"),
between Send accounts and Remove accounts: it asks the license worker to post a link to the owner's channel
(`askAccountList`; the worker section above), and the page there lists every store's accounts, free or given and to whom,
never their passwords, where the owner can also add accounts, change one's password or email, give one back or remove
it (the owner's request: "make it to where I can edit the list"). Nothing gains a field, so the paused web version is
unaffected.

From 1.9.103 order names read as text and orders get pictures more often (the owner's screenshot: Target orders named
"Pok&#233;mon Trading C…" with the store's mark where the product's picture goes). The desktop app turns an HTML-only
email into text decoding only `&amp;` and `&nbsp;`, so the page now reads the rest (`decodeHtml`, through a textarea) in
what each sync hands it (subject, text and the images' alts) before parsing, and `tidyOrders` puts right saved orders'
`item`, `buyer`, `shipTo` and `shipAddr`; it runs inside `oneStoreRun`, so at the same moments as the one-store pass (at
unlock, or after the first sync round, and after merges). `pickProductImage` matches words without codes or accents
(`nameWords`, `plainText`), and takes an image that looks decorative (`DECOR_IMG`, e.g. Target's `fmt=png-alpha`) when its
alt names the item (2+ words). Orders of one item at one store share a picture (`pictureKey`, `shareOrderPictures`: one
without gets the first found), at tidy time and after each sync. Each inbox looks again once for pictures
(`imagesV103`, a per-device inbox field in `SYNC_DEVICE_FIELDS`). **Picture** on the Orders selection bar
(`openOrderPicture`) sets a link (https only, with a preview) on the orders picked and, ticked to start with, the item's other
orders, with Undo, or removes it; its Find links (`pictureFinds`) open the store's search (Target, Pokémon Center) and a
picture search, where the owner copies the image's address. The order editor has the same Find links and puts a new
picture on the item's other orders while "Use this picture for the N other orders of the same item too" is ticked. The
Picture window also takes a picture pasted (Ctrl+V, anywhere while it's open: a copied picture comes as an image, maybe with
its address as text and an `<img>` as HTML, as Firefox writes it, while a spreadsheet cell, which comes with a `<table>` and a
picture of the cell, pastes as its text), dropped anywhere in the window, chosen as a file, or given as a `data:image`
address (`DATA_PIC`, as Google Images copies its thumbnails) (the owner sent the products' photos): `pictureFromBlob`
makes a WebP copy at most 160 pixels a side (`PIC_SIDE`; cards show 44, the success image 96), kept once in the shared
setting `itemPics` (`{id: {data, at, unusedSince}}`, id an FNV hash of it, merged per picture like `genDrafts`, all of them
under `PIC_TOTAL` characters since the vault is one localStorage record; `syncMerge` keeps both sides' pictures when two
devices add some before they agree on any version of the list), and the orders get `image` `"pic:<id>"`
(`picRef`), so an item's orders carry one copy. Cards show it through one object URL per picture (`picURL`,
`orderImageSrc`); the success image draws its data; the phone's snapshot leaves it out (links only); and the order editor
shows an empty link box that keeps it unless a link replaces it. `tidyOrders` notes when nothing points at a picture any
more (`unusedSince`) and drops it 30 days later (`PIC_KEEP_MS`). A reference to a picture not kept counts as none
(`hasPicture`). A picture taken off on purpose (Remove picture, or the editor's link cleared) stays off: the order gets
`noPic`, which sharing and email pictures respect, and setting a picture clears it. Before this device's first merge with
the online copy (`SYNC.oneStoreDue`) a sync gives pictures, from emails or other orders, only to the orders it added, and
leaves the look again (`imagesV103`) for a sync after the merge. Orders picked of different items say so, and their other
orders start unticked; a link is refused when two were pasted into one (`twoLinks`: a picture's address running into
another, or onto the one that was there; an address inside one, as Cloudinary or Cloudflare write them, is fine), and the
box starts selected so a paste replaces it. Save applies once, waits for a picture still being read, and stops on one that
couldn't be read; a closing window takes no more clicks (`el.inert` in `openLayer`'s close, for every window). Orders
without a number that were deleted, or saved, under a name with codes still match the email's row read as text (`keyAsText`
in `planOrderImport`), and when `tidyOrders` reads one's name as text its old key goes in `deletedOrders`, so an older
device's email sync doesn't add it again (and a merge drops one it did). Older pages show an order with a picture
added without it (and their order editor drops the reference on save). Orders gain `noPic` and settings `itemPics`, so the
paused web version is unaffected.

From 1.9.104 a store's stand-in is never a product picture (the owner's screenshot: Delta Reign pre-orders showed a gray
shopping bag). Target's pre-order confirmations have no photo of the item, only `…/Target/gray-bag` with the item's name as
its alt, which 1.9.103's `DECOR_IMG` rule took for the photo (two alt words matching) and shared to every order of the item.
`PLACEHOLDER_IMG` (that, and addresses named no-image, image-not-available, image-coming-soon or placeholder) is never picked,
and an order showing one counts as having no picture (`hasPicture`): its card and the success image show the store's mark,
the phone gets none, it isn't shared, the order editor shows no link for it (and doesn't copy it to the item's other orders),
Picture offers no Remove picture for it, and a real photo (Target's shipping email has one, another order of the item, or
Picture) takes its place on every order of the item. Each inbox looks again once (`imagesV104`, per device like
`imagesV103`). With the item's own photo a stand-in, another product's photo would have won, so `pickProductImage` now skips
one whose alt is cut short (ending in `...` or `…`: Target's "Up next" picks, whose names keep only words the whole set
shares) and one whose alt names another product: it must have every word of the item's name (a short name like "Delta Reign
ETB" against the store's full title) or at most one word the item's name lacks (the set's Three-Booster Blister photo isn't
its Elite Trainer Box's, either way round). An item named by a code has no words to go by. A forward's links are taken off
an item's line (`dropLinks`): Gmail's plain text puts each product link on a line of its own between the name and `Qty:`,
which was read as the item (so the order was named `<https://click.oe1.target.com/…>` and, with the rule above, got no
photo), and Outlook glues it onto the name; `tidyOrders` puts saved names right (one that was only a link is "Order" again).
Status emails: "arrive today" reads as arriving, and Premium Bandai's "Shipment Delay Notice" no longer reads as shipped.
These were checked against 30 of the owner's real order emails, run through the desktop's own parser and both pages: the
only differences from 1.9.103 are these fixes. Inboxes gain `imagesV104`, a per-device field, and the orders' data doesn't
change otherwise, so the paused web version is unaffected.

From 1.9.105 (the owner's requests, with screenshots of a Target order's confirmation and cancellation emails and of a
success card showing "$14,70…"), Orders has **Delete N canceled** (beside Select all, on the All, Needs attention and
Canceled lists): the canceled orders the page shows (`CXL_SHOWN`), deleted with `forgetOrders` and Undo. With desktop 13
(`CAN_TRASH_ORDER_MAIL`) its window's "Also move their emails to Trash" (ticked) asks the desktop app's
`trashOrderMail(cfg, [{no, since}], keep)` for each connected inbox in turn, a hundred numbers to a call: it searches the
main folder (All Mail on Gmail, with X-GM-RAW) and Spam for the order numbers (20 to a search, from 3 days before the
order), reads each email found, and moves to Trash those with one of the numbers as a whole word and none of `keep` (the
numbers of the orders staying in FAFO, and of those that shipped something before they were canceled). A search or move
the server refuses is an error, not "none found" (imapflow answers false), and on a server without MOVE it copies to Trash
and deletes only once the copy worked (`moveMail`, which Clean emails and moving orders out of Spam use too); `partial`
says more matched than one call reads (3000 a folder). `canceledPlan` runs again on the click, so an order a sync moved on
meanwhile stays, and counts for the window the orders with no number, those that shipped first and those sharing a number
with one that stays. The orders go first; the window says which inbox and part it's on, then closes with a toast (Undo
brings the orders back; the emails stay in Trash), or says which inbox failed, with Undo, in the window or a toast.
Older downloads get "Get the newest FAFO" there instead (`upd-get`, handled in the window, since the page's click
handler skips windows). `ORDER_MAIL.busy` holds back an automatic update restart. Canceled orders deleted any way still
count in Generate success's stick rate: `forgetOrders` keeps each one's `{at, store, inbox, qty}` by its order key in
the shared setting `canceledGone` (the newest 3000, none ordered over 400 days ago); `unforgetOrders` (Undo, adding it back) takes it out, an order with that
key again counts instead, and two devices that both add to it before agreeing on a version keep both sides' entries
(`syncMerge`, as for `itemPics`). Generate success shows the **stick rate** (Show stick rate, on to start): of the
period's items at its store and inbox, whatever the boxes include, how many weren't canceled, as a percentage
(`stickPct`: never 100% with one canceled, nor 0% with one stuck), a green and red bar and the counts, also a line in
Copy text. A number too wide for its tile (Spent) gets smaller, down to 30px, before anything is cut. Showing on Orders
is chips, Today, Yesterday, Weekly (the last 7 days, as on Generate success), Overall and Custom
(`ORDER_PERIOD_CHIPS`, `data-act="order-period"`), with This billing week, Last week and the last 30 and 90 days under
More (`#o-period`); the saved values are as before. Settings gain `canceledGone` and nothing else changes, so the paused
web version is unaffected.

From 1.9.106 Clean emails clears a store's newsletter that sounds like a delivery (the owner's screenshot: Best Buy's "Your
next computer has arrived", a laptop sale sent to each account, kept since "arrived" protected it). From a store's newsletter
address (`CLEAN_STORE_FROM`, or relayed from one), "arrived", "arriving", "on its way" and "alert" keep an email only when its
subject also names an order, package, shipment, delivery, purchase, item, card, refund or return (`CLEAN_STORE_WEAK`,
`CLEAN_STORE_REAL`, `storeGuarded` in `applyCleanSafety`, for its Spam rule too; it only ever clears more than `cleanGuarded`,
so a store's sale it cleared stays cleared); its other words still keep it, and stores send their order mail from other
addresses (`BestBuyInfo@emailinfo.bestbuy.com`, `orders@oe.target.com`). A forward ("FW: …") whose subject has only
"arrived", "arriving" or "on its way" to protect it counts as a sale for that subject (`CLEAN_SALE`, which the desktop app gets
as `promoSubject`), so the app reads it to find who sent it: a store's newsletter forwarded by an account's mailbox goes, and
anyone else's is checked by its original subject and opening lines, as before (a forwarded "Arriving today: … Order #…"
stays). The page sees subjects without "FW:", so that part only changes what the app reads. `CLEAN_RULES_KEY`
takes in `CLEAN_STORE_WEAK`, so auto-clean looks back 30 days once. 1.9.106 also has the web version follow releases again
(the next section). Nothing gains a field.

From 1.9.107 the web version sends slots to the seller like the desktop app (the owner's report: a slot submitted in the web
version said Submitted, never Pending approval, and nothing reached their Discord channel). Every step of sending to the
seller checked for the desktop app (`DESK`), so a browser only made a plain copy of the slots and marked them submitted with
no `to`. They now go by `sellerLic()`: the desktop's license key, or in a browser the one the vault syncs with
(`S._local.lic`, which stays when sync is turned off), or one Submit asks for when there's none (`ss-lic`; kept in
`S._local.lic`, with sync still off, once the license worker accepts it). That covers Submit's files (`csvToSeller`,
`canSendToSeller`), Pending approval and Success (`refreshApprovals`), pulls (`canTellSeller`, `flushPulls`), the slot
limit and Request more slots. A slot marked submitted with no `to` and no batch since the web version began (`unsent`,
`UNSENT_FROM`, 1.9.65; from 1.9.52 a licensed desktop always set one) counts as not sent: switched on, it shows Not sent yet,
with a note, and Submit sends it (`slotsOut` leaves it out of `active`); switched off, the mark goes (`setSel`). A key kept in a
vault that never synced starts its `_local` with what's there as `seen`, so turning sync on later doesn't take every setting
from the browser. Order alerts for buyers, Settings → License and Accounts to assign
stay in the desktop app. Nothing gains a field (`_local` is per device and never synced).

From 1.9.108 the web version says when a newer release is out (the owner's request: their phone's tab kept running 1.9.106
after 1.9.107 came out, so slots still went nowhere). The page asks its own address with `HEAD /` (the web worker answers
`x-orbit-version`) as it starts, which is the version it's running (`WEB_UPD.mine`), then every 10 minutes while it's shown,
whenever it's shown again (`visibilitychange`, `pageshow` from the page cache) and back online, at most every 2 minutes
(`webVersionCheck`). With a newer one out: unlocked, a bar under the top bar (`#web-upd`, `webUpdBar`, in the sticky header,
so it stays in view; one line on phones) says "FAFO X is out." with Reload (`webReload`: lets a save and a sync round
finish; in collecting mode it asks first) and Not now (until the next release); on the lock screen with no password typed
and no window open, it reloads by itself (`webReloadOnLock`, also right after locking, at most once every 10 minutes per tab),
and the lock screen after a reload says "Updated to version X" (`#lock-done`, sessionStorage `orbit-web-updated`). The page
has no version of its own built in: right after a release, a page that loaded from a worker instance still on the old one
can take the new one for its own and miss that bar (the next release shows it). Nothing runs in the desktop app, on
claude.ai or from a file, and an address without the header does nothing. Tabs on 1.9.107 or older need one reload by hand.
Nothing gains a field.

From 1.9.109 FAFO lives at the owner's domain, **fafoaco.com** (bought 2026-10-10, the owner's request: "I want everything
merged over to a domain"). The custom domains are added in Cloudflare's dashboard, not in `wrangler.toml`, so deploys need
no access to the domain and leave them alone: the web worker (`app`) answers at `app.fafoaco.com` (the app), `fafoaco.com`
(the front page, `web-worker/src/site.js`, with `/download` and `/app` redirects and the release it serves) and
`www.fafoaco.com` (to `fafoaco.com`); the license worker at `license.fafoaco.com`; the phone relay (`orders`) at
`orders.fafoaco.com` (attached 2026-10-11; `PHONE_RELAY` from 1.9.110, below). The old addresses keep working, since every FAFO before 1.9.109 has them built in. The page uses `RELAY_NEW` first
and `RELAY_OLD` when a network blocks it (some filters block newly registered domains): `relayProbe` asks both
`/discord/ready` 1.2 seconds after it starts and after a request can't connect, `relayFetch` (every license server request)
sends a GET again to the address that answers but never a POST or PUT, the old one is kept per device for 6 hours
(`orbit-relay`), and `licFetch` and the update mirror (`updateMirror()`) use the address that answers. Continue with
Discord opens the address that answers, so Discord's OAuth2 redirects need `https://license.fafoaco.com/discord/callback`
too (the worker sends the callback on the address the sign-in started from), which has to be registered before a page using
the new address ships; review links in the channel name whichever address the app used. The update copy (`updViaMirror`)
asks `relayProbe` first, since a locked FAFO makes no other request that would notice a network change, then tries the
other address's copy if that one fails. `WEB_URL` is `https://app.fafoaco.com`; FAFO in
a browser at the old address (`ON_OLD_WEB`) says it moved, on the lock screen and above every page (`movedHTML`,
`paintMoved`, repainted by `syncShow`), and that a vault that isn't synced needs sync or a backup to come along, since a
browser keeps each address's data apart; a synced vault with changes not sent yet (the hint's `dirty`) is told to unlock
there first, and one whose sync is stuck (no online copy yet, an error, offline, paused) to fix it or take a backup. Also
from 1.9.109 (the owner's choice: "change the front page to discord login"), a browser with no vault opens on **Continue
with Discord** (`renderLock`'s `webStart`, `webDiscordStart`): the sign-in that hands out keys gives an account with a license
its key back at once, and a new one waits for the seller's approval (kept in `orbit-web-keyreq` until the vault opens, so it
goes on after the page is closed or reloaded; coming back to the tab checks at once, and the web version's reload for a new
release waits while the password step shows); with the key, `webGotKey` asks `/vault/info`, and the master password
either opens the synced vault (`syncStartFrom`) or makes a new vault that syncs from the start (`webVaultSubmit`: `_local`
set as Turn on sync sets it for a vault with no online copy). The master password stays: it's the key the vault is
encrypted with, which Discord can't stand in for. Have your license key? Enter it instead opens Open my synced vault (which
from 1.9.113 makes one for a license with none online yet, below), and Use this browser only (`LOCK_LOCAL`) makes a vault in
the browser as before; a browser that has a vault unlocks with its
password, and the desktop app and a claude.ai copy (`ON_CLAUDE`, which can't reach the license server) are unchanged. The
moved note and Settings → Web version & sync say Continue with Discord or Enter it instead, and Erase vault's message names
them (`erasedMsg`). The line under the wordmark on the lock, license and sign-in screens is "Cop it. Track it. FAFO." (the
owner's choice; it was "Checkout profiles, addresses and cards"). Nothing gains a field.

From 1.9.110 the phone tracker's built-in relay is `orders.fafoaco.com` (`PHONE_RELAY`; the owner's request, "add
orders.fafoaco.com and switch FAFO to it if it's safe"). The relay's code, read with the Cloudflare connector on 2026-10-11,
answers any site (`Access-Control-Allow-Origin: *`), its tracker routes never check which address they were called on (only its
legacy Discord routes, which 1.9.40 calls on the old address, build their callback from it), and its phone page asks it
only by relative paths (`/s/`, `/cmd/`, `/push/`, `/vapid`, `/sw.js`, the manifest); the one old address in it is the
contact (`sub`) in its push alerts' VAPID claim, which needn't match. Both addresses are the same worker and the same stored
snapshots, so a tracker turned on before keeps `orders.orbit-app.workers.dev` (`PHONE_RELAY_OLD`; its phone keeps working and
its link doesn't change), and only trackers turned on from 1.9.110 get the new address. That's the one that answers on this
network (`phoneRelayPick`, asking both `/vapid`), so its phone link opens here too. Every request goes through `phoneFetch`:
on the built-in relay one that can't connect goes to the other address unless it's a POST (an alert's send, which may have
arrived), and that tracker uses that address for up to 6 hours, in memory until FAFO restarts (`phoneAlt`, `phoneBase`); your
own relay with its write token never falls back. Turning the tracker on when the first upload fails no longer leaves Settings
showing a QR code for a tracker that wasn't saved (`phoneConnecting` holds back `pushPhone`'s redraw, and the form is drawn
again if Settings redrew during the upload): the form stays as typed, one connect runs at a time (a form drawn meanwhile says
Connecting…), and an upload that can't connect (`phoneFetch` marks it `net`) says "Couldn't reach the relay" instead of
"Failed to fetch". Known gap: the phone link is the address the computer reached, and the phone page only asks its own address,
so a phone whose own network blocks the new domain (newly registered domains, for its first weeks) can't open a new tracker's
link while the computer can; the same id works on the old address. The phone page itself is the relay's and still says Orbit; its
own scanner refuses a code for another address ("a different tracker address"), so a phone already on the old address scans a
new tracker's code with the Camera app. Nothing gains a field.

From 1.9.111 the web version's Continue with Discord sends its address (`web`) with the sign-in, so Discord's last page has
Back to FAFO (the worker section above; the owner's request, 2026-10-11: buyers signed in, saw "Go back to FAFO" in the tab
Discord had opened, and didn't find their way on to make profiles). Back to FAFO can open FAFO in a second tab of the same
browser, and both tabs reach the master password, so a vault made or opened in one stops the other making one over it: a
`storage` event, or a check before and after Create vault's and Open vault's slow steps (`webVaultTaken`), shows the lock
screen for it instead, with "FAFO was set up in another tab of this browser" (`WEB_TAKEN_MSG`), and unlocking opens the vault
as saved at that moment (`lockRecord`), not as it was when the lock screen was drawn, which would save an older copy over the
other tab's. A sign-in picked up as the page loads (a reload, or FAFO opened in Discord's tab) is asked about at once and says
"Checking your Discord sign-in…", with Continue with Discord held back until the answer, so it isn't started again. Nothing
gains a field.

From 1.9.112 a store login needs its inbox (the owner's request, with a screenshot of Add store login's "Inbox (optional)":
"Make this a required step. Guide seller through if they don't know how to set up their inbox"). Save login says to add one
(`readImap`'s `empty`, in the editor's own words, `say`), also when editing a login that has none. The inbox follows the
account email until it's picked or anything in it is typed by hand, its password too (`followEmail`): a saved inbox with
that mailbox is ticked for you (`#l-ibx-auto`; `savedInboxFor`: the same address first, then `mailboxKey`, where a +tag never
counts, nor a Gmail address's dots, so the dot and +tag versions sellers make accounts with find their one inbox), otherwise the new inbox's email is filled in without its
+tag (`baseMailAddr`). A new inbox typed with a saved one's address links to it and only gives it a password typed there,
never the provider and server the fields guessed. **Set it up step by step** (`data-ig-start`, on a new inbox's
fields in the store login editor and in Add inbox; `openInboxGuide`) walks through it: Your inbox (the address and its
provider; an inbox already saved with it is offered, or refused in Add inbox), App password (`APP_PW`'s steps and links,
`appPwGuideHTML`'s `paste`), then Paste it, which the desktop app checks by signing in (`testInbox`, Check and use; a failure
says why with `mailError` and offers Use it anyway) before filling in the editor's fields (`#i-ready`). A double tap
can't skip a step (clicks within 400 ms of one are dropped) or, when a click closes the guide, press the store login
editor's button underneath (a closing window is inert, so clicks fall through: `eatClick`). A browser can't sign in
to email, so the web version says the desktop app checks it when it syncs. Import accounts, login Mass edit and imports still
save logins without an inbox. Nothing gains a field.

From 1.9.113 an order with no picture gets its product's picture by itself (the owner's request, 2026-10-12: "make FAFO put
the picture on automatically after every order completion"; Target's pre-orders show a gray bag and Pokémon Center's emails
have no photos). `autoPictures` asks the license worker's `/pictures/find` (above) about each item (`pictureKey`) whose orders
have no picture and none taken off on purpose (`noPic`), newest first, `AUTO_PIC_PER_RUN` at a time, with `sellerLic()`; a
found picture is kept like one added by hand (a WebP copy in `itemPics`, with `from` and `name`, which the Picture window
shows as "Found on TCGplayer: …") and goes on every order of the item (`autoPicApply`), and later orders of it get it from
`shareOrderPictures`, which `autoPictures` runs first. It runs after unlocking (`scheduleAutoPictures`, then every 30
minutes), after a sync round that changed something, after orders are added (the order editor, pasted emails, the own
server, the desktop's email sync), never before this device's first merge (`SYNC.oneStoreDue`), during a sync round, with a
window open (an open order editor would save over it) or out of sight, and it stops when locked or turned off. Items that
found nothing are asked again after 12 hours, doubling to a week, and one the server was still reading the catalog for in
half an hour (`orbit-autopic` in localStorage, per device, hashes of the names only, cleared by Erase vault: `clearStore`);
a 429 holds it an hour. The pictures are written with the orders' references (`autoPicApply`), never before. The toast on
Orders has Undo, which puts back what the orders had and notes the items in the shared setting `autoPicsNo` (hashes), so
they aren't looked up again while a photo from the store's email, another order of the item or Picture can still go on
(not `noPic`). Safari and every iPhone browser can't write WebP (canvas gives a PNG, too big), so `pictureFromBlob` writes
a JPEG on white there, for pictures added by hand too. Settings → Preferences → Find product pictures (`settings.autoPics`,
shared) turns it off. A browser vault with no license key (Use this browser only, never synced) asks nothing. Orders gain
nothing, settings gain `autoPics` and `autoPicsNo`, and `itemPics` entries gain `from` and `name`, which 1.9.112 keeps; the
desktop app gets the pictures through sync, and finds them itself once desktop updates follow again. The selection bar
can take several rows on a narrow phone, so the page's room at the bottom follows its height (`renderBulk`).
Also from 1.9.113 (the owner's request: "copy all just name, address line 1, address line 2, or city"), Generate's selection
bar has **Copy**, and the right-click menu the same items (`draftCopyItems`, `copyDrafts`): the selected drafts' names (as the
Name column shows them), address lines 1 or 2, or cities, one per line (CRLF) in the order shown, as jigged; a draft without
one leaves an empty line, so the lines match the drafts row for row, and the toast counts them. Nothing gains a field. The
Send accounts window says one person gets as many as their slot limit (the worker's `accountLimit`, 2026-10-12), where
1.9.101 to 1.9.112 say 20.
Also from 1.9.113 (the owner's request, 2026-10-12: a buyer who entered their license key in the web version was told to
turn on sync in a desktop app they didn't have), Open your synced vault (`openSyncSignIn`: the web version's Enter it instead,
and Open my synced vault after Use this browser only or in the desktop app) makes a synced vault for a license with none
online yet. Its first step says so and its button is Continue, which asks `/vault/info` (the key alone is enough; Enter in the
key box with no password just moves on to it): with no synced vault the dialog becomes Create your synced vault, by the key's
last four, which takes a master password twice (`making`; Enter in Master password moves on to Confirm) and makes a new vault
that syncs from the start, as Continue with Discord does (`makeSyncedVault`, which both use: nothing is written when this
browser has a vault by then, checked again right before writing). Every press asks `/vault/info` again before refusing
anything (the button says Checking…, then Creating… or Opening…), so a vault another device made meanwhile is opened if the
password is its own (also following the create step's own advice, "turn on sync there, then open it here", whose link goes
back to opening; the create step stays on screen until that's known), and otherwise the dialog says another device just made
one; another tab's vault shows its lock screen (`WEB_TAKEN_MSG`), checked before each request too; a key the server doesn't
know is refused as before. Messages show under the box they're about (the key, Master password, or Confirm and the rest), with
the cursor in that box and the message scrolled into view. Changing the key goes back to opening, the boxes hold still while a
request is out, Cancel then stops it (nothing is made or opened after the dialog closes: `syncStartFrom` now takes a `still`
callback, asked once the vault is sealed, right before anything is written), a press within 600 ms of the switch to creating
is ignored (and the cursor goes back to the box it was in), and Enter in a box goes ahead (its button is outside the form, so a
browser never submitted it; not keyCode 229, Safari's Return that picks an input method's word, nor a held key). Its Discord
button (Got your key with Discord? Continue with Discord) hands over to the first screen's own Continue with Discord, which
waits for the seller's approval, keeps the sign-in across a reload and has Back to FAFO (from Use this browser only's screen it
goes back to the first screen); until 1.9.113 it was Fill it in with Discord, a sign-in of its own with none of those. A
Continue with Discord left waiting behind the dialog is cleared once the vault opens, and one that finishes behind it no
longer takes the cursor (`webShowPassword` leaves it while a window is open). Continue with Discord's Create asks `/vault/info`
again too (`webVaultSubmit`): a vault another device made since the sign-in is opened with that password if it's its own, and
otherwise its password step asks for that one; a press only goes on while it's still the same sign-in (`webDc.gen`: Start over
and a new sign-in change it), and its open step asks again right before writing (`syncStartFrom`'s `still`). Another tab's
vault also redraws Use this browser only's screen (`webVaultTaken`), whose own Create writes nothing once the screen has moved
on or over a vault another tab saved meanwhile. The desktop dialog and Enter your new master password start with the cursor in
their password box (`autofocus`; openLayer's first focus was the hidden username box for password managers). The release note
doesn't mention it: only desktop users read notes, and updating one already has a vault. Nothing gains a field.
Also from 1.9.113 (the owner's request, 2026-10-13: "give jig function to mass edit… the same jig ability as in generate";
1.9.74 and 1.9.90 had kept bulk Jig on Generate), Mass edit on Profiles has Generate's Jig: Jig for (Target or Pokémon
Center, the shared `jigFor`), Jig on Address line 1 and 2 for Target, Jig for Pokémon Center on line 2, and Jig on City and ZIP
code, each as a box with Shuffle in place of the field (`pmJig`, after what's typed and the new random names; `pmPkcCrowded`
counts the other Pokémon Center profiles on the street). Each profile's shipping address gets its own way of being written,
none like another saved address or a draft (the profiles' own shipping addresses don't count, as Generate leaves out the
drafts it jigs, so one can keep its spelling once the others run out). Billing never gets jigged: until 1.9.116 a profile
billing to its shipping address whose address Jig changes went on billing to the address (and name, after Jig for Pokémon
Center doubles a letter) as it was, as Jig on one profile does, unless Bills to was ticked; from 1.9.116 Bills to has to be
picked (below). Cards keep their name. Addresses outside the US are left as they are, and switching Jig for stops the other
store's Jig. Nothing gains a field.

From 1.9.114 the phone's tabs along the top (`#mnav`) start with Orders, then Profiles, as the sidebar always has (the
owner's request, 2026-10-13, with a screenshot of app.fafoaco.com: "Put Orders before Profiles"); FAFO already opens on
Orders. Nothing gains a field.

From 1.9.115 the web version gets the orders the seller places on accounts they gave the buyer (order alerts for buyers,
the worker section above; the owner's request, 2026-10-13, once the front page said orders show up after the runner checks
out): `scheduleSellerAlerts` and `pollSellerAlerts` ran only in the desktop app, with its license, so a buyer who only used
app.fafoaco.com never saw one. They now run where `sellerAlertsCan`: the desktop app, or the web version on its own address
(`WEB_SELF`, not claude.ai or a file) once the vault has a license key (`sellerLic()`, which `alertApi` now uses for every
call; the seller's side stays in the desktop app), and only in the vault itself (`MODE`, not a code being filled in).
`sellerAlertsWait` holds an ask back while a window is open or email syncs (`syncBlocked()`: the order editor saves its
Status over a newer step), checked again once the answer is in (nothing goes in and `sellerSince` doesn't move, so the next
ask gets the same alerts), and, with sync on, until the copy has caught up with the online one (`sellerCaughtUp`: the
online copy read in the last 30 seconds by a round not left waiting for a window, `SYNC.gotAt`, which a round whose own
upload failed still sets): it starts a round, unless sync is in trouble (offline, an error, a password to type), and asks
the moment a round has caught up (`sellerAlertsSynced`, from `syncExclusive`, not a timer: a background tab or a minimized
window only runs timers once a minute, by when the copy would count as behind again). On an older copy (before this
device's first merge, a tab back in view, a hidden one) the alerts would add again orders deleted on another device, undo
edits made there and alert again about orders other devices already had (the review's repro, 2026-10-13). `syncMerge` also
keeps them deleted: a seller's order added on one side after the other deleted it, and one whose number was deleted on
purpose since the two sides last agreed, whichever side has it (`u.v.fromSeller`; alerts never add one with a deleted
number), as a 1.9.112 desktop can bring one back (its merge lacks the rule; a random run of a 1.9.112 desktop with a
1.9.115 browser brought one back in 120 of 3000 runs without it, none with it). So deleting an order typed by hand with
the same number as the seller's deletes the seller's copy too (`sync-merge.test.mjs` tests both). A browser tab in the
background asks only if it can show a notification (`webCanNotify`: permission given, not Android, nor a browser whose
`new Notification` threw once, `orbit-notify-failed` in localStorage, as Android's do even asking for desktop sites);
otherwise the buyer's desktop gets the alert, with its Windows notification and the phone's, and the tab asks once it's
shown again, as it does back online (`sellerAlertsBack`, at most once a minute; a phone's browser stops a background tab's
timers). Each request gives up after 20 seconds, `sellerSince` never goes back when a merge brought a newer one meanwhile,
nothing is applied to a vault locked meanwhile, and a new order gets its picture right away (`autoPicturesSoon`). FAFO
neither asks for notification permission nor tries one where it can't show it (`NO_NOTIFY`). Clicking a notification
about an order from the seller opens Orders on All, with every inbox and store and no search, not Needs attention. A device
whose sync needs the new password (changed on another device) doesn't ask until it's typed. The web version has no
Settings → Alerts, so the buyer's own Discord webhook for these is still set in the desktop app. Only slots on Use Assigned
Account get these: an order on the buyer's own store login reaches FAFO through that login's inbox, which only the desktop
app syncs. Nothing gains a field.

From 1.9.116 Mass edit on Profiles with Jig on (any of Jig on Address line 1 or 2, Jig for Pokémon Center, Jig on City or
ZIP code) needs Bills to picked: Change N profiles stays off until it's Their shipping address, or A different address typed
in full (the owner's report, 2026-10-14, with screenshots of 19 profiles jigged for Pokémon Center and Change lit with Bills
to on Pick one: "Fix it to where the buyer has to pick a billing address"). Until then billing silently stayed as it was.
`pmPlan` adds a soft error (`["pm_bill", …, true]`: the button stays off, the preview of the jigged addresses still shows,
headed "Preview: pick where they bill to, to go on") whenever a Jig mode is on and Bills to has no pick, ticked or not;
`pmJig` no longer keeps billing as it was. Turning a Jig on ticks Bills to, on Pick one with its message under it, and
turning the last one off unticks it if nothing was picked. Their shipping address with Jig warns how many will bill to
their shipping address as Jig writes it (virtual credit cards only), counted after Jig, which leaves some as they are; A
different address bills each in its own name before Jig for Pokémon Center doubles a letter. Without Jig nothing changes. Jig on one profile (its menu, the profile editor) still keeps billing
as it was. Nothing gains a field.

From 1.9.117 a read-only **IMAP** tab is in the sidebar, under Store logins (the owner's request, with a screenshot of
aphrowuu.com's IMAP page; display only, nothing sent to the server). `renderImap` shows the slot summary (each store's
switched-on count over its `capOf` cap, and `slotsInUse`/`slotAllow` overall, each row linking to Submit), the store
logins with no inbox (`!l.inboxId`) under **Needs an inbox** with a Set up inbox button that opens the login editor
(`edit-login`) and a note that Use Assigned Account profiles need none, and each saved inbox with how many logins use it.
Only the desktop app signs in to an inbox, so its live status is per-device (`inbox.syncError`, `inbox.lastSync`, in
`SYNC_DEVICE_FIELDS`): the desktop variant (`DESK`) shows Connected/Error with the last check and a Test button
(`edit-inbox`, where the check lives), the web variant shows "Status shows in the desktop app", a disabled Test and a note
that inbox passwords stay in the vault (from 1.9.147: that they leave it only with the slots submitted on that inbox's
accounts; from 1.9.149, with the vault's license key, also on Test, which signs in from FAFO's server: below). The
sidebar item's badge counts the logins needing an inbox. The view is additive and gated on `UI.view === "imap"`; nothing
gains a field, and since desktop updates are paused the desktop variant is dormant until they resume (the web variant is
what ships).

From 1.9.118 the IMAP tab's web note (`renderImap`'s `webNote`, web only) also says that pulling orders from your email
happens in the desktop app and that the web version tracks orders by pasting confirmation emails, so a web buyer who saves
an inbox doesn't expect orders to appear on their own (the owner's request: buyers should track their own orders, which the
desktop app's email sync does privately in their sealed vault). Copy only; nothing gains a field.

From 1.9.119 the step-by-step inbox guide's already-saved state reads as a clear reuse, not a dead-end (the owner's report:
typing an inbox already in FAFO flipped the button to "Use this inbox" and looked like the guide stopped). In the store
login guide (`openInboxGuide` with `o.saved`), `notes()` now shows a green "already set up" callout (`#ig-saved` gets
`ig-ready` and the new `ig-good` class, a check icon, `--ok`) reading "You already set up this inbox in FAFO — no need
to redo it. Use it for this login.", toggled off when the email changes; Add inbox (where `next()` refuses a duplicate)
keeps the plain note. A fresh inbox still walks through all three steps. Copy and styling only; nothing gains a field.

From 1.9.120 the **Orders page** has the same look as the rest of the revamp (the owner's request, 2026-10-14: "revamp
the Orders, profile, login etc tabs", Orders first): a header with the period line ("Weekly · Oct 8 – Oct 14", or "All
time"; `ordersSub`), four KPI cards — Spent (with a "▲12% vs the previous week" delta from `prevRange`, else "not
counting canceled"), Checkouts, Active and Stick rate — each with a small honest sparkline (`orderSpark` over the
period's days, empty unless two days carry a value; `sparkDays`), a **Status** panel whose stacked bar and its legend
are the stage filter (`STAGE_COL`, the `order-stage` chips restyled, with All and Needs attention), the Showing period
controls as before (`orderPeriodHTML`), the store chips and the inbox as a dropdown (`ordersInboxPick`, `#o-inbox`,
handled in the delegated change listener like the period controls; picking one clears the store filter as its chip did),
a toolbar (Delete N canceled, Select all), and each order as a **compact row** (`orderRowHTML`, `.orow` CSS grid: thumb,
title, store·#order·×qty·date, price and a soft status pill, with the warning/From-your-seller/ship-to/Address-or-Details
expander/tracking lines on their own full-width line, and share/edit/delete). Every handler is unchanged (`order-sel`,
`order-sel-all`, `order-stage`, `order-period`, `store`, `orders-del-cxl`, `order-addr`, `order-share`, `edit`/`delete-order`,
`orders-sync`, `gen-success`, `email-import`, `new-order`, and the `#bulkbar` Picture/Delete), and selection, drag,
Shift+click and Ctrl+A still key off `.order[data-oid]` and `.o-pick`. The only change in what the numbers mean: the KPIs
and the Status bar now follow the store filter too (not just inbox and period), so the headline matches the rows below.
Additive and display-only; nothing gains a field, so the paused desktop version is unaffected (it keeps 1.9.112's Orders
page until desktop updates follow again).

From 1.9.121 the **Profiles page** gets the same look (the owner's request, Profiles after Orders; "slim them down"): the
header first, then a KPI strip (`p-kpis`: a count per store with its colour dot — Target red, Pokémon Center blue — plus
Ready and Need attention over `profilesInView`), a segmented store filter (`p-storeseg`, a `.seg` of All / the stores in
use, replacing the store chips; the group chips stay mobile-only), and the Comfortable card slimmed to the mockup
(`slipHTML`, `.slip-slim`): the store mark, name and group, a city line (`pin`), a card line (`dollar`), and a readiness
**status pill** (`profilePill`: "Ready to submit" when `profileProblems` is empty, else the first blocker — Needs a card /
Needs a login / Needs an address / …). The full detail (address label, email, phone, billing, store, the inline Add
buttons) moved off the Comfortable card to the editor; Compact and List are unchanged, as are every handler (`sel`,
`sel-all`, `store`, `group`, `profile-view`, `edit`/`dup-profile`, `profile-menu`, `rename`/`delete-group`, `import`,
`new-profile`), selection/drag/Shift (still `.slip[data-pmenu]` + `input[data-act="sel"]`), the issue icon, Mass edit,
Duplicate, Jig, the split note and the unlinked-login alert. Also in 1.9.121, Clean emails' sale rule (`CLEAN_SALE`) now
also matches "% savings" and "Save up to $N" (not only "% off"), so Best Buy appliance-deal subjects are caught (the
owner's screenshot of a dozen Best Buy sales in Spam); desktop-only, so it reaches no one until desktop updates resume.
Additive; nothing gains a field, so the paused desktop app (1.9.112) is unaffected.

From 1.9.122 the **Store logins page** gets the same look (the owner's request, Store logins after Profiles; "ship it"):
a KPI strip (`p-kpis`: Logins, Inbox connected, Need an inbox, Inboxes) under the header, and the Comfortable login card
slimmed (`loginCardHTML`, `.slip-slim`): the store mark and the account email, a `store · group · label` line, an inbox
**status pill** (`.ppill` — "Inbox connected" with the inbox address, or "Needs an inbox"), and "Used by N profiles"
(`loginProfiles`). The Account/Password/Inbox detail list and the full linked-profile chips moved off the Comfortable
card (Copy password stays in the card's actions and the right-click menu); Compact and List are unchanged, as are every
handler (`login-sel`, `login-sel-all`, `login-view`, `login-group`, `edit`/`delete-login`, `copy-login-pw`, the
`data-lmenu` right-click menu, Import accounts, Add store login), the group chips, the unlinked-login alert and the
Inboxes section. Additive and display-only; nothing gains a field, so the paused desktop app (1.9.112) is unaffected.

From 1.9.123 the **Cards page** gets the same look (the owner's request, Cards after Store logins; "Keep going with
Cards"): a KPI strip (`p-kpis`: cards, virtual, physical, in use, and expired when any) under the header, and each
Comfortable card keeps its full visual (`ccHTML`) with the body slimmed to the shared design language (`renderCards`,
`.card-item`): the card title and group up top with the reveal/copy/edit/delete actions, then a row of status pills
(`.ci-pills`: Expired `.ppill-bad`, Virtual · provider `.ppill-info`, and Used by N profiles `.ppill-ok` / Not used
yet), the virtual card's details on their own line (`.ci-sub`: Locked to … · Limit … · Funded by …) and its note below
(`.ci-note`). Compact and List are unchanged, as are every handler (`card-sel`, `card-sel-all`, `card-view`,
`card-group`, `card-group-menu`, `reveal`, `copy-card`, `edit-card`, `delete-card`, `export-cards`, `import-cards`,
`new-card`, `new-card-group`), the group chips, card search (`cardMatches`), the Note column in List and the bulk bar
(Edit names, Put in profiles, Export, Move to group, Delete). Additive and display-only; nothing gains a field, so the
paused desktop app (1.9.112) is unaffected.

From 1.9.124 the **Submit page** gets the same look (the owner's request, Submit after Cards; "ok lets do it"): a KPI
strip (`p-kpis`: profiles, selected, then approved, submitted, pending approval, declined and in the latest batch when
any; the sent slots split by `subState` so they add up to the old Submitted, "submitted" being those sent before
approvals or as a code), an action panel (`.sub-act`: "N new picks ready to send", the reassurance and destination text
as before, the Submit button, and the slot allowance as a meter, `slotAllowHTML`, which keeps its request status,
over-limit warning and Request more slots), and each store (`.sub-store`) with its mark (`storeMark`), its cap link and
count, "Cap reached" under the count (the section's edge in `--caution`), a meter of its switched-on slots by state
against its cap (`.sub-meter`: approved/submitted `--ok`, pending `--caution`, declined `--danger`, staged `--info`) and a
pill per state (`.sub-pills`; the old "N saved" chip repeated "N profiles" and is gone). Slot cards (`submitRowHTML`,
`.sub-slot`) show their state as a pill (`ppill`, with the old icons, `.ppill-ic`), a card line and an account line
(`.sl-line`), and when it was sent; a switched-on card's border is its state's colour (`st-ok`, `st-warn`, `st-bad`,
`st-stage`). Staged is `--info` because `--accent` is red in the default and light themes and gold in space and
space-light, where it would read as declined or pending. Over the slot allowance the panel says Too many slots switched
on (Submit then opens the limit dialog, as before), and a meter's label names approved and submitted apart, as its pills
do. Pill and label text is 4.5:1 or more in all five themes (measured on Submit, Cards, Profiles and Generate, its ticked
rows too, compositing the pills' tints): the light theme keeps the dark themes' yellow, blue and violet, so `.ppill-warn`, `.ppill-stage`,
`.ppill-info`, `.sub-full` and `.sl-seller` get a darker shade there; space-light darkens `.ppill-warn`, `.sub-full`,
`.ppill-info` and `.sl-seller`; both light themes darken `.ppill-ok` and `.ppill-bad`; and the default theme (no
`data-theme`, so `:root:not([data-theme])`) lightens `.ppill-bad` and `.ppill-info`. Space and space-blue are unchanged.
Every handler is as it was (`slot`, `fold`, `cap`, `sel-store`,
`desel-store`, `submit-slots`, `submit-to`, `slot-request`, `pulls-retry`), and so are the swap-at-cap and pull
dialogs, the notes and the search. Additive and display-only; nothing gains a field, so the paused desktop app (1.9.112)
is unaffected.
Also from 1.9.124 the **Generate page** gets the same look (the owner's request, 2026-10-15: "Do Generate next then ship
both of them at once", so both are in this one release): a KPI strip (`p-kpis`, as on Profiles: Drafts, Ready, Need
attention, and Share an address when any; ready means `draftProblems` finds nothing), each draft's readiness pill under
its name beside its group (`draftPill`, as `profilePill`: Ready, titled Ready to import, or its first problem, Needs a
name or Needs an address in red, Name, Address, Email or Phone to fix and Needs an email or a phone in amber, with +N for
more), and "Same as N other drafts" as a blue pill (`.ppill-stage`, the `--info` pill, matching the KPI's dot). The draft
table stays a table: its rows are `tr[data-dmenu]`, which the right-click menu uses and Duplicate's scroll to the new
drafts finds with `closest("tr")`. The Profile column is 23% (19% before), so the pill and the group usually share a
line on wide screens (at 1180px about half the pairings still wrap); the narrow screens' cards get the pill line too.
A ticked row is tinted with `--accent` (`.plist tr.is-sel td`), so a few pill shades are scoped to `.glist` to keep
4.5:1 there in every theme (`.ppill-stage` in Dark and space-light, `.ppill-warn` in light, `.ppill-bad` in space and
space-blue). Every handler is as it was (`gen-sel` with Shift+click, `gen-sel-all`,
`gen-edit`, `gen-del` with Undo, `gen-open`, `gen-import`, `jig-for`, the bulk bar and the right-click menu), Copy reads
the drafts, not the table, and the Jig for Pokémon Center note is unchanged. Nothing gains a field.

From 1.9.125 the **IMAP page** gets the same look, the last tab of the revamp (the owner's go-ahead, 2026-10-15, for a
counts strip to match the other tabs): a KPI strip (`p-kpis`) under the header, led by Slots, the slots switched on of
the license's limit (`slotsInUse` / `slotAllow`, as the Slots card says them; its dot `--violet`, `--danger` once over),
then Store logins' Logins, Inbox connected, Need an inbox and Inboxes. Need an inbox counts, as Store logins does, the
logins without a saved inbox: none, or one that's gone (`!inboxById(l.inboxId)`; an Undo after its inbox was deleted, or
two devices' edits, can leave a login linked to a deleted inbox, which the login editor already shows as none). The
page's Needs an inbox list and warning and the sidebar badge, which until 1.9.124 counted only the logins with no
`inboxId`, now count the same way, as does the phone tab, so Inbox connected and Need an inbox always add up to Logins.
The slot bars are `--info` (they were `--accent`, which is red or gold in four themes, as Submit's staged slots moved to
`--info` in 1.9.124). The phone's tabs (`#mnav`) gain IMAP after Logins, with the sidebar's badge: from 1.9.117 it was
only in the sidebar, which phones hide. A long email under Needs an inbox wraps (`.inbox-email`
`overflow-wrap:anywhere`, the button `flex:none`; both classes are only on this page) instead of running under Set up
inbox on a phone. The rest of the page is as it was (its markup without the strip is 1.9.124's, but for such a login),
and every handler too (`edit-login`, `edit-inbox`, `view` to Submit). A slot limit the license worker changes reaches it
too: `refreshSlotAllow` (at unlock, and every minute while Submit or IMAP is shown) redraws either page, where it redrew
only Submit and ran only there. Nothing gains a field.

From 1.9.126 installed apps follow releases again (the owner's request, 2026-10-15: "Sync up desktop and website"):
`channels.json` is `{"desktop": "follow"}`, and 1.9.126 went to both feeds, bringing desktops up from 1.9.112 (its note
is written for them, under 600 characters). First, a review of 1.9.113 to 1.9.125 for the desktop found no new
`pvDesktop` call (so no new download: wrappers 10 to 13 run it), and it was run in the desktop app itself (Electron 33
under Xvfb): a 1.9.112 app, locked, downloaded the signed page from a local feed, restarted itself into it and said so
on its lock screen with the whole note, then every page opened with its desktop parts (Sync all, Delete N canceled with
Trash, IMAP's Connected / Error and Test). 1.9.126 fixes what that review found only the desktop shows. There "Inbox
connected" now means the inbox's last sign-in on this computer worked (`inboxCheck`: `syncError` gives Inbox error, red,
with its reason on hover; no `lastSync` yet gives Not checked yet), on Store logins' cards (`loginInboxPill`), after the
inbox in Compact and the List (`loginInboxMark`: Error, Not checked) and in both counts strips (`loginInboxCounts`,
`inboxKpis`, with Inbox error and Not checked yet when there are any, so the counts still add up to Logins); it meant
only a saved inbox, which is what it still means on the web. A sync's start and failure redraw IMAP and Store logins too
(`syncViews`), and IMAP's card shows Connecting… and the sync's progress (`data-sync-status`) while the desktop signs
in. The sidebar's IMAP comes after Store logins' groups, which hang under the item above them. And `syncMerge` keeps
both sides of `autoPicsNo` with no version to go by, as for `itemPics` (Undo on found pictures on two devices before
they agree; `sync-merge.test.mjs`). The web version's pages are 1.9.125's but for the sidebar. Nothing gains a field.

From 1.9.127 **Generate is only for premium buyers** (the owner's request, 2026-10-17: "How do I hide the generate tab?
And only allow premium buyers to use it"; they chose to mark buyers themselves and to hide it from the rest). The page
asks the license worker's `GET /premium` with `sellerLic()` at unlock, then every 10 minutes while it's shown and within a
minute of the license changing (`refreshPremium`; a failed ask goes again a minute later, and at once on `online`), and
keeps the last answer per device for that license (`orbit-premium` in localStorage: `{h, p, o, at}`, `h` a `syncHash` of the
key, never the key; also in memory, `premiumMem`, for a browser that blocks storage; cleared by Erase vault), so offline the
last answer holds; a 401 counts as not premium, other errors (the worker's 503 included) change nothing. Another tab of the
browser follows the stored answer (a `storage` event); `premiumApply` redraws against what this tab drew (`premiumShown`). `canGenerate()` (that answer, in the vault itself,
`MODE`) decides the sidebar's Generate and the phone's tab; `leaveGenerate` sends a view still on Generate to Orders
(`renderSide`, `renderMain`, a stale click, `openGenerate`). Without a license key (Use this browser only, a code being
filled in, a claude.ai copy) there's no Generate. Drafts (`genDrafts`) aren't touched: they sync as before and come back
with premium. The seller's own FAFO (`owner`, on the desktop or the web) gets Settings → **Premium buyers**
(`isPremiumOwner`, `askPremiumList`), whose Choose who's premium posts the worker's link to the channel. Pages before
1.9.127 show Generate to everyone until they update, and it's hidden in the page, not locked: everything Generate does
happens on the buyer's computer. Nothing gains a field.

From 1.9.128 the app shows FAFO's logo, "Speed", where it had Bruno Ace SC's FAFO since 1.9.76 (the owner's request,
2026-10-17, with a screenshot of app.fafoaco.com's top bar: "Change logo to current logo"): in the top bar, and on the lock,
license and Continue with Discord screens (`logoHTML`, `logoSVG`: a copy of `web-worker/src/brand.js`'s, so keep the two
the same; FAFO for screen readers). Its height is `--lh` times the text size (`--fs`): 44px in the top bar, 76px on the
lock card. It takes the front page's colours (`--lg1..3`, `--lg-aco`, `--lg-glow`): the dark ones with their glow on a dark
background, the light ones in the Light and Space light themes and on the paper lock card of Dark and Light. Bruno Ace SC
still writes FAFO in the share image's footer. The front page's mockups of the app (its sidebar, the Discord-to-FAFO tile,
its lock card) show the logo too, and no longer load Bruno Ace SC. Nothing gains a field.

From 1.9.129 **Jig on Profiles is only for premium buyers** too (the owner's request, 2026-10-18: "Take away jig options in
profile unless they are premium user"), by the same answer as Generate (`canJig`, which is `canGenerate`): without it the
profile editor has no Jig links, Jig all, Jig for or its note (`addrBlock`'s `jig`; its click handler checks again, so a
Jig link left in an editor drawn before premium was taken off does nothing), a profile's ⋯ and right-click menus have no
Jig address (`profileMenuItems`, and `jigProfile` checks), and Mass edit has no Jig on Address line 1 or 2, Jig for
Pokémon Center, Jig on City or ZIP code, Jig for or its note (`PM_JIG`; Random phone numbers and New random first and last
names stay). Generate's Jig goes with Generate. With premium every page, menu and window is as 1.9.128 drew it. Hidden,
not locked, as Generate is. Nothing gains a field.

From 1.9.130 the app has **Invoice** (the owner's request, 2026-10-18: payment plans through Stripe, the license worker
section above), shown only once the worker says payments are on for this license (`GET /billing` → `on:true`; with them
off every view's markup is 1.9.129's). `refreshBilling` asks at unlock, every 5 minutes while shown, when Invoice or Submit
is drawn, on coming back to the tab or online, and every 4 seconds for 3 minutes after Stripe was opened; a 401 counts as
off, other errors keep the last answer. Only `{h, on, plan, exempt, block reason}` (from 1.9.143 also `plans` and whether there's a subscription, `sub`) goes to localStorage (`orbit-billing`,
for other tabs and a fresh unlock); the invoice and amounts stay in memory and go at lock. `renderInvoice` (sidebar after
Submit, with "!" when blocked or the number owed; phone tab after Submit) shows Friends and Family ("Nothing to pay"), no
plan (the two plan cards: Pay per checkout, or Monthly with "Add 15 more slots"), pay per checkout (counts strip, the
invoice table: date, store, order, item, whose account — "Your account" with the login it matches, "Account your seller
gave you" or "Added by your seller" — due by, Due / Overdue / Paid / Canceled · no charge / Waived / Disputed / On hold,
and Pay $x on Stripe), or "Monthly subscription plan" with Nothing due (or what's still owed), renews or ends, add or
remove the extra 15 slots, Cancel plan (asking what comes after), Switch to pay per checkout, and Payment failed / Pay
now or Finish payment. Stripe opens from a window that asks the worker as it opens and then shows a real link (`openStripe`;
a fresh click, so no popup blocking; the desktop opens it in the system browser), and closes itself once the payment
shows. Submit (`openSubmitSlots`) asks again when a block is cached and opens `billingBlockDialog` (Open Invoice and the
direct action); both send paths carry `on: slotsInUse()`, and a 402 keeps a key typed into Submit (`keepTypedLic`) and
opens the same window, or the plan's slot-limit window for over-limit (`planLimitDialog`, which offers the extra slots in
place of Request more slots). `reportCheckouts` tells the worker about orders on the buyer's own accounts that were out as
slots: an order's `sentTo || inbox` whose hash is in `report.accts`, or, for one with neither, the one profile on its store
shipping to its address (`billAccountOf`); never `fromSeller` orders, nor pasted ones whose date is only the paste day
(`atGuess`, cleared when the confirmation syncs); 'placed' then 'canceled' (only when a store email canceled it, `o.dates.canceled`),
each once (`o.billTold`, synced like `buyerTold`); cancels of orders deleted before they went wait in `S.billCancels`
(this device only, never synced, like `pulls`). Notices: new checkouts on the invoice and ones due within a day (synced
settings `billToldAt`, `billRemindAt`, so one device tells). A submitted slot keeps the account it was sent with
(`subs[].acct`), and pulls send it with `storeKey`, so the worker closes the right window. **Deleting a profile whose slot
is out now pulls the slot first** (`pullDeleted`, every delete path; the confirm says so), billing on or off, so the
seller is told. The owner's FAFO gets Settings → Billing (`billingSectionHTML`, See billing → `askBillingList`), with a
warning when order alerts aren't on there. Orders gain `billTold` and `atGuess`, subs `acct`, settings `billToldAt` and
`billRemindAt`, which 1.9.112 keeps; `billCancels` is device-only.

From 1.9.131 Export profiles has **Valor JSON** (the owner's request, 2026-10-20, with an export from Valor AIO), between
AYCD JSON and CSV (`toValor`, `profiles-<date>-valor.json`). It's laid out as Valor's own export of a profile group: one
object keyed by each profile's id, a new v4 UUID per export (`valorId`; key and `id` the same), each profile with `name,
email, phoneNumber, billingSameAsShipping, oneCheckout, quickTask, card {holder, number, expiration, cvv, type}, shipping,
billing, id, totalSpent` in that order, and each address `firstName, lastName, addressLine1, addressLine2, city,
countryName, countryCode, state, zipCode`. The owner's file showed: billing written out even when it's the shipping address,
the card number in fours (`valorNumber`; an Amex 4-6-5, as the owner's Valor export of 2026-11-15 confirms), the expiry
MM/YY (`valorExp`; Valor's docs say so too), the phone 555-010-1234 (`valorPhone`: 10 digits, or 11 starting with 1, for a
profile shipping to the US or Canada, or with no country, and not a `+` number of another country; anything else as typed),
the state and country written out (`aycdState`, `aycdCountry`), `quickTask` false and `totalSpent` 0. Card types: visa (the
owner's file), amex (the owner's export of 2026-11-15), and mastercard and discover from converters that write Valor files
(no Valor source for those), else `unknown` (as Profile Builder writes), none for a card with no number. A card with no name
gets the billing name. Store logins and groups aren't in Valor's profile, and the note says to import the file into a
profile group (Valor's separate Profile Groups import takes another shape). Nothing gains a field.

From 1.9.132 Export profiles also has **Stellar JSON** and **Hidden JSON** (the owner's request, 2026-10-20, with an
export from each bot), after Valor JSON (`toStellar`, `toHidden`, `profiles-<date>-stellar.json` and `-hidden.json`). Both
are a list of profiles in the order of the owner's files, with billing written out even when it's the shipping address,
the card number's digits, the card's own name or else the billing name, and the phone's digits only, as both ask (a US or
Canadian one's 10: `plainPhone`, on `phone10`, which `valorPhone` now uses too). **Stellar**: `profileName, email, phone,
shipping, billingAsShipping, oneCheckoutPerProfile, billing, payment {cardName, cardType, cardNumber, cardMonth, cardYear,
cardCvv}`, each address `firstName, lastName, country, address, address2, state, city, zipcode` with the country and state
as codes (`stateCode` turns a written-out US state or Canadian province into its code), the expiry 07 and 31, and the card
type Visa (the owner's file), MasterCard, Amex (the owner's export of 2026-11-15) or Discover, the only four Stellar's guide
says it takes (`STELLAR_TYPE`; MasterCard as The Profile Builder writes it, though Stellar's guide spells it both ways). A
Target RedCard is Visa, its PIN as the CVV, as Stellar's Target guide says; the note counts RedCards with no PIN
(`stellarNoPin`), since the card editor allows one. Any other card gets no type, and the note counts them
(`stellarCardless`).
**Hidden** (Hidden AIO) is AYCD's published profile layout, as `slotAycd` sends the seller's channel (FAFO's AYCD JSON export
has `size` and `profileGroup` instead of `notes`): `name, notes, billingAddress, shippingAddress, paymentDetails
{nameOnCard, cardType, cardNumber, cardExpMonth, cardExpYear, cardCvv}, sameBillingAndShippingAddress, onlyCheckoutOnce,
matchNameOnCardAndAddress`, each address `name, email, phone, line1, line2, line3, postCode, city, country, state` with
the state and country written out (AYCD's spec: long form; `HIDDEN_COUNTRY` has AYCD's Czech Republic and Turkey where
FAFO's list says Czechia and Türkiye), the expiry 07 and 2031, the card types AYCD's spec names
(`HIDDEN_TYPE`: Visa, MasterCard, AmericanExpress, Discover, JCB; a RedCard as Visa; others none; FAFO's own AYCD files
have written Amex since 1.9.87 and still do), and `matchNameOnCardAndAddress` true when the card's name is the billing
name (the spec's meaning). No Hidden docs were found, so beyond Visa and AmericanExpress (the owner's export of 2026-11-15)
its card types are AYCD's. Store logins and groups are left out, and the note says so. Nothing gains a field.

From 1.9.133 Profiles has **Copy and Paste** (the owner's request, 2026-10-20, with a screenshot of 121 selected
profiles: "copy everything in Jigless and pasting into another group without losing data in Jigless group"). Copy is on
the selection bar (before Mass edit), in the right-click menu of selected profiles and of one profile ("Copy", above Copy
as JSON), in a profile group's menu (and Ungrouped's: "Copy its N profiles") and Ctrl+C (with profiles selected, no text
selected and no box being typed in). It keeps their ids in this tab only (`PROF_CLIP`, with a weak reference to the vault
object, emptied at lock; never saved or synced), and a copied profile's other stores that a split makes later (an old
vault's profile on two stores, `<id>.<store>`) go with it. Paste is a "Paste N profiles" button on Profiles while something is copied, in a
group's menu ("Paste N profiles here…"), in those right-click menus and Ctrl+V (`openPasteProfiles`): it asks for the
group (the one shown to start; New group… is made only on Paste) and what to add to each name, previews the names, and
makes a copy of each profile in that group as Duplicate makes one for its own store (`copyProfile`: the same card, store
and login, phone, size and Only one checkout, the email as it is, addresses of their own; slots, submitted marks and
checkouts stay with the originals, which don't change), then shows that group with the copies selected, with Undo (which
also removes a group the paste made). Two profiles on one store can't share a name (the license worker pairs a buyer's
Target and Pokémon Center profiles by name), so each copy's name gets the text added (`pasteNames`: after a space unless it
starts with a sign, as "-S"; "copy" to start), numbered " 2", " 3"… where its store has that name; a person's Target and
Pokémon Center profiles get one new name between them, unless one of their stores has it. Nothing gains a field.

From 1.9.134 Clean emails also clears Riot Games' "Login Code: 123456" and "Welcome to Riot Games" and Best Buy's "Your
Password Reset verification code" (the owner's request, 2026-11-04, with a screenshot of their inbox: "add this to the email
delete list"), which every other sign-in email is kept from. The desktop app's own subject check would keep any code, and only
its survey senders get past it, which also skips its check of a forward's opening lines (handing those senders' mail back in
the one scan put forwarded Best Buy pickup and order notices in Trash: the review caught it). So the scan with `CLEAN_RULES`
stays 1.9.133's, and `cleanScanFolder` first runs a scan of its own with `CLEAN_CODE_RULES`, whose only survey senders are
`CLEAN_CODE_FROM`, the sites' own names exactly ("Riot Games", "Best Buy"; the app tests a sender's name and address apart, and
names a group of one address and subject after its first email, so a reply under another name never rides in; one the app
would hand back anyway, from a newsletter address or Spam, goes with them, an hour later). Of what it hands back,
`cleanAddCodes` takes only `CLEAN_CODE_DROP`'s emails: from the site's address (`relayedFrom` for relayed mail) under the
site's own name ("Riot Games", "Best Buy", as the owner's screenshot shows them), never a support or customer care address (support, care or help in the address,
`CLEAN_CODE_PERSON`: the app takes "RE:" and "FW:" off subjects, so a reply to one reads like it), and with the whole subject,
so "Your login code was used" or "Welcome to Riot Games! Your receipt" stays. They become groups of their own (`g.code`, which
`applyCleanSafety` doesn't guard; Always keep still wins), come out of the other scan's groups, and the codes the app had
counted as kept safe come off that count (`g.fresh`: those that count never had, so Always keep doesn't count them twice).
The codes' scan runs first, so a code that arrives between the two is only in the other one, kept and counted (and held an
hour by auto-clean). A look-back starts when each scan searches (on a UTC date, or on a server with WITHIN, such as Dovecot
or Fastmail's Cyrus, so many seconds back), and a scan reads 3000 emails and 800 forwards at most, so on the Clean page a
codes' scan after the other one says which codes that one read, for the count, whenever the first found a code it counted;
if it fails, or midnight UTC passes meanwhile, the scan adds no codes this time (auto-clean, which doesn't show the count,
runs none). Everything else is offered, kept and counted
as in 1.9.133. The gaps, as the codes' scan hands these
back like the site's own email and the page can't tell: a forwarded "Welcome to Riot Games" goes (one the app kept by its
opening lines stays in the kept-safe count), and so does a code forwarded under a subject that protects nothing ("FW: is this
legit?"), or by a mailbox whose own name is exactly the site's. A forward that keeps its subject ("FW: Login Code…") is
kept, as the app checks a forward's own subject first. Wrappers older than 10 (which ignore the rules) get
no codes' scan, and one that fails or finds the folder rebuilt adds nothing (`r.codesMissed`). The Clean page shows a
sender's codes as one row ("Login Code: ••••••", `cleanCodeSubject`). Auto-clean and Clean emails from the phone leave each
an hour after first seeing it (`CLEAN_CODE_WAIT`, `cleanCodeSort`), in case someone is signing in with it, since the app
doesn't say when an email came: when each was first seen is kept per device by inbox, folder and UIDVALIDITY
(`orbit-clean-codes` in localStorage, read once and then kept in memory, message numbers and times only, cleared by Erase
vault), noted once the move is known (one whose move failed stays due), not at all when the codes' scan didn't count (and
then a first 30-day look-back isn't counted as done), nor by a run Erase vault came during (`cleanCodeGen`). An email a scan
looking back L days returns came after that date less a day (`b`), so one still noted that the codes' scan didn't return was
moved or deleted meanwhile (by another computer cleaning the same mailbox, say) if that scan looked back as far as it could
be old by then, and is forgotten; otherwise (an old one the first 30-day look-back found, or one that aged out of a 3-day
look-back) the next codes' scan looks back that far (`need`, at most 31, a day's room as midnight can pass during a code's
hour), and as far again until it goes once found, while the other scan keeps 1.9.133's look-back. With two computers on one
mailbox that's 5 days, not 31. When the codes' scan didn't count, the other scan's emails that look like codes are held
too, but not those left in a group the codes were taken out of (`g.trimmed`: another email under the first one's name). A run stops when the vault locks during it (its Always keep and Clear all of Spam can't be read),
and the phone's request then waits for its next check; a Scan on the Clean page the vault locks during offers nothing. A Scan on the Clean page
offers them at once. `CLEAN_RULES_KEY` takes in the new rules, so auto-clean looks back 30 days once.
`.github/scripts/clean-rules.test.mjs` runs sample mail, forwards and support replies included, through the desktop app's own
`scanPromos` (against a pretend mail server) and the newest page, compares what's offered and the kept-safe count, email by
email (with and without Always keep on those senders) and as a whole in the Inbox, Spam and both, with 1.9.133 (a later page: with its own scan without the codes' one),
and tests the wait, on pull requests (it fails if the newest page has no `CLEAN_CODE_RULES`). Nothing gains a field.

From 1.9.135 a Scan on the Clean page can read **All inboxes** (the owner's request, 2026-11-05, with a screenshot of the
Inbox menu above Scan: "Enable auto clean for all inboxes not just indiviually ones"; auto-clean's own Inboxes menu already
had All inboxes, `autoCleanTargets`). `#cl-inbox` starts with All inboxes (N) where more than one mailbox has a password, and
it's the pick to start with (`cleanPick`: `CLEAN.inboxId` `"all"`, `CLEAN_ALL`, the same value auto-clean's setting uses, or
an inbox's id; `cleanTargets`), whatever auto-clean's own Inboxes menu says (until 1.9.135 the Scan's picker started on
auto-clean's inbox). All inboxes reads each mailbox once (`cleanMailboxes`, by `cleanBoxKey`: `mailboxKey`, with
iCloud's me.com and mac.com as icloud.com; the copy whose last check worked first, and the next copy, `cleanCopies`, when it
can't sign in at all): a vault can hold one twice, a Gmail dot version from before 1.9.112 or Import accounts, which would
count its emails twice. Another alias of one mailbox saved as its own inbox still counts twice (nothing moves twice: its
second move finds the emails gone). `cleanScan` scans each inbox's folders in turn (the progress names the inbox), and a result's
parts, its emails by where they are, are `"<inbox id>|<folder>"` for All inboxes and the folder alone for one, as before
(`cleanPartFolder`, `cleanPartInbox`; a uid in `g.uids` is `part + ":" + uid`), so a sender's emails are one row across the
inboxes (the row says which inbox, or "N inboxes" with them on hover) and Move to Trash moves each inbox's own with its own
UIDVALIDITY (`r.uidValidity[part]`), going on to the next inbox when one fails and saying which, and the rows left unticked
stay unticked after it (they came back ticked before). Each part's inbox is read before anything moves, so a lock meanwhile
lets the move that was confirmed finish, as 1.9.134's did, and `CLEAN.busy` always clears (the review caught 1.9.135's
first version throwing there and leaving it on, which held back auto-clean, sync and update restarts until FAFO restarted).
The result keeps each inbox's address as it was read (`r.emails`, `cleanPartEmail`), so one deleted during the scan or
since is still named. Clear all of Spam changed during a scan drops the result ("Scan again") when a Spam folder was read with
another value than it ends with (`spamUsed`, read just as each Spam folder's scan starts, so on and back off counts too). An inbox that can't be checked is named above the results and in a toast (`r.failed`, with the folder
when its other folder was scanned: "one@…'s Spam"), and the others are scanned (one inbox picked still stops there); when
none can be, the toast names each; one with no Spam folder is named too. Clear all of Spam's rule goes by each inbox's
folders (`applyCleanSafety`): a row's emails in an inbox where they're all in Spam get it, as that inbox's own Scan has them,
so a sender in one inbox's Inbox and another's Spam can be kept in the first and offered from the second (the row keeps only
those parts, and the others count as kept safe). Always keep and the codes (1.9.134) work in each inbox as they do for one,
and the kept-safe count adds up each inbox's. `clean-rules.test.mjs` scans three sample mailboxes (`SERVER.accounts`, a
`FakeImap` per account) and checks that All inboxes offers and keeps exactly what each inbox's own Scan does (Inbox, Spam and
both, and a sender in one's Inbox and another's Spam, with Clear all of Spam on and off), one row per sender, Riot's codes one
row, Move to Trash per mailbox with its own UIDVALIDITY and on past one that fails, unticked rows, a lock while moving, a
mailbox saved twice (and one copy that can't sign in, and iCloud's me.com), a mailbox that can't sign in, one whose Spam fails after its Inbox, none that can, one deleted during or after
the scan, Clear all of Spam changed during it (and on and back off), and one inbox picked; it fails if the newest page has no `CLEAN_ALL`. Nothing gains a field.

From 1.9.136 the Clean emails page has **Find in Spam** (the owner's request, 2026-11-05, with a screenshot of Target's "Get
ready for something special! Items from order #… are about to ship.": "Enable a search function that moves these type of
emails from spam to inbox"; asked, they chose a new download and "Also keep moving them"). Move order emails out of Spam
(`rescueSpam`, Settings → Preferences) only moves an order email the receiving server verified came from the store's own
domain (DMARC), which one forwarded or relayed by Hide My Email isn't, and there was no other way to move mail out of Spam,
so desktop 14 (the v1.9.136 download) adds two: `listSpam(cfg)` (Spam's emails from `days` back, at most 1 to 90, the newest
3000: UID, sender's name and address, subject, when it came, `verified` the store `verifiedBy` confirmed, the folder's
UIDVALIDITY, `noSpam`, `partial`) and `spamToInbox(cfg, uids, uidValidity)` (those UIDs to the Inbox, only while the Spam
folder's UIDVALIDITY is the one listed, and only those a UID SEARCH still finds there: `gone` counts the rest, so a move
never counts one auto-clean or another computer took meanwhile; a refused move says the emails are still in Spam;
`desktop/test/spam-move.test.cjs`). `verifiedBy` is `verifiedFrom` on headers the mail provider wrote: the leading run of
Authentication-Results whose authserv-id is the IMAP server's provider's (`AUTH_IDS`: Google, iCloud, whose BIMI header comes
first, Yahoo and AOL, Fastmail, Zoho) or shares its domain (not an IP address's), and of those the first with a DMARC result,
since on a server that writes none the top one is the sender's own, and a forged pass under the provider's own fail doesn't count;
Microsoft's has no authserv-id, so outlook.com mail is never shown as verified. Desktop 14's `scanPromos` (Clean emails) also
returns each offered email's own sender's name and address and its subject, as it came, by UID (`g.env`): a forward's own, not
the original's its row shows. Tested with real imapflow against a test IMAP server (hoodiecrow) too. What a search matches is the page's, so it can
change with a page update: words (`spamWords`: lowercase, accents off, split at anything not a letter or digit), each of
which must start a word of the subject, the sender's name or address, or the real sender of one relayed by Hide My Email
(`spamMatch`, `relayedFrom`), so "ship" finds "shipped" but not "membership", and an order number's start finds it glued to
"are". A switch in the header (`CLEAN.mode`) shows Find in Spam: a search box, the same inbox pick as Clean emails (All
inboxes too, each mailbox once, `cleanMailboxes`, `cleanCopies`), 7, 30 or 90 days, and Search (or Enter); the matches,
newest first and ticked, with their inbox, day and "From target.com" when verified; Move N to Inbox (`spamMove`, each
inbox's details read first, so a lock meanwhile lets the move finish), with "Keep moving emails like these out of Spam on
every sync (every one that matches, ones left unticked too)" to save the search too, or, with nothing found, Keep moving
emails like these; when it can't be saved, the page says why (30 kept, or no word of 3 letters). The search box keeps the
cursor through a redraw (a sync finishing, `renderMain`). Saved searches are the synced
setting `spamMoves` (strings, the newest first, at most `SPAM_MOVES_MAX` 30, each `spamMoveQuery`: one line, at most 80
characters, with a word of 3 or more, so "a" can't move all of Spam), shown as chips with × like Always keep. Each sync of
an inbox (`syncOneInbox`, after `rescueSpam`) runs them (`spamMovesRun`): Spam from as far back as the sync looks, or 30 days
the first time this FAFO runs a set of searches on an inbox (`SPAM_MOVES_SWEPT`, in memory), and moves what any of them
matches as they are once Spam is read (one taken off meanwhile moves nothing), whoever sent it: the owner chose that over
moving only what they look at, so a scam with the same words moves too. The sync's toast counts them with the verified ones
("moved N emails out of Spam"). Clean emails never offers what a saved search matches, in the Inbox or Spam, by auto-clean
or the phone either, and counts it kept safe: `applyCleanSafety` first takes out of each row the emails whose own sender and
subject (`g.env`, which `cleanScan` carries onto its merged rows by "part:uid") a saved search matches, so it's judged as Find
in Spam sees it (a forward's row has the original's sender and subject, a Hide My Email row the real sender; the reviews caught
a saved search on a forwarder's name that auto-clean trashed from Spam every 10 minutes, and then from the Inbox once the sync
had moved it there), then checks the row as before (`kept`). In Spam it also keeps what Find in Spam's search on screen matches
(`spamOnScreen`: only while that result shows, on Clean emails in Find in Spam), so auto-clean leaves it for the Move; locking
drops the result, and Find in Spam's Search and Move wait while auto-clean runs (it reads what's on screen as it starts).
A download before 14 can't see the emails' own senders: with saved searches there (synced from a computer with the new
download) Clean emails and auto-clean don't scan Spam at all (`spamBlind`), as that's where the searches' emails wait for the
other computer's sync: the Scan's result says "Spam wasn't checked" with Get the newest FAFO (`r.blind`), auto-clean's last run
a note (`lastNote`, apart from `lastError`, so a real inbox error still shows), and that Spam's 30-day look-back is owed
(`autoClean.spamOwed`) for the first run that can check it, while the Inbox is swept as usual and judged on rows only. Saving a search drops Clean's result on screen, and Clean emails' Inbox pick drops Find in Spam's.
Clean emails lists the saved searches beside Always kept ("Kept by Find in Spam searches", × takes one off), and Find in Spam
says while auto-clean runs that Search and Move wait for it (its boxes stay usable). A Clean result is stamped with the saved
searches it was judged with (`spamMovesStamp`): once they change, here or by a sync from another computer, it's dropped (Scan
again) rather than moved. The phone's Clean emails says when Spam was left alone, and so does the Clean page with auto-clean off.
Saved searches are `{words: {q, at}}`, keyed by `spamKey` (the search's words), so two devices that each save one before they
agree keep both (`syncMerge` treats `spamMoves` as `itemPics`), and with the version they started from one taken off stays off
(`sync-merge.test.mjs`). Searching and moving use `CLEAN.busy` ("spam",
"spam-move"), so sync, auto-clean, update restarts and Clean's own Scan wait for them as for a scan. A download before 14
(`CAN_SPAM_MOVE`) gets "Get the newest FAFO download for Find in Spam" and a search that does nothing; the web version shows
Clean emails' "This works in the desktop app". `clean-rules.test.mjs` runs the real `listSpam` and `spamToInbox` against the
pretend mail server (three mailboxes: matching, All inboxes, Move with a ticked one left, a Spam folder rebuilt since the
search, one that can't sign in and one with no Spam folder, a download before 14, locking while searching and moving, saved
searches' look-back and one taken off mid-run, Clean never offering a saved search's match, by Clean's rows or, for a
forward or an alias, by its own envelope, in Spam and in the Inbox after the sync moved it, a download before 14 not scanning
Spam (the note, the Inbox swept, the look-back owed and paid with the new download), a result on screen kept from auto-clean only while it shows, Find in Spam waiting for auto-clean, and a move counting
what was gone), and fails if the newest
page has no `CAN_SPAM_MOVE`. Settings gain `spamMoves`, which 1.9.112 syncs as it is.

From 1.9.137 Find in Spam's saved searches also run **every 10 minutes** on their own (the owner's request, 2026-11-05, with a
screenshot of Find in Spam: "can you automate this part every 10 minutes as well"), where 1.9.136 ran them only in each email
sync (every 15 minutes, and only on inboxes on Auto). While the vault is unlocked, a check each minute (`scheduleSpamMoves`,
from `startApp`; `spamMovesTick`) runs them on each mailbox once (`cleanMailboxes`, as Find in Spam's All inboxes, whether its Auto
sync is on or not, and the next copy, `cleanCopies`, when one's Spam can't be read: `spamMovesRun`'s `out.failed`) whose last run
was 10 minutes ago (9.5 to 10.5, by the minute's check) or with other searches (`SPAM_MOVES_AT`, by `cleanBoxKey`: `{at, key}`,
`spamMovesKey`; a sync's run counts, so it isn't run twice, and a run that couldn't read Spam counts too, so a mailbox that fails
is asked every 10 minutes, not every minute, except a sync's on one copy of a mailbox saved twice while another copy may still
work (its own last read of Spam didn't fail, `SPAM_LIST_FAILED` by inbox id: a `syncError` can be old, on a copy not on Auto),
which the sync doesn't try; cleared at lock, and never noted by a run the vault locked during), so a
search saved here or synced in from another computer goes within the minute with its 30-day look-back. Every run, a sync's too,
looks back at least to the start of the mailbox's last run that went through, read and moved (`SPAM_MOVES_OK`, kept across a
lock, by a hash of the mailbox, `spamOkKey`, with the searches' words), with a day's room, 3 days at least (`SPAM_MOVES_DAYS`)
and 30 at most (`spamMovesDays`), or 30 when none has with these searches: so a lock or a sleep of days, a sync whose own run
was skipped while this one held its mailbox, or an inbox's address changed to another mailbox misses nothing, and a move that
failed is tried again at the next run, looking back to the last one that went through. Desktop 14's limit stays: a run reads
the newest 3000 emails in Spam from that far back (`partial`) and counts as gone through.
It waits while email syncs (`SYNCING`: a sync runs them itself), Clean emails or Find in Spam is busy (`CLEAN.busy`) or
auto-clean runs, and goes at the next minute's check; a sync starting meanwhile stops it after that mailbox. One run per mailbox
at a time (`SPAM_MOVING`): a sync's on a mailbox the 10 minutes' run is on does nothing, and update restarts wait for it
(`autoUpdBlock`). What moved is a toast per inbox ("…: moved N emails out of Spam"). Find in Spam says every 10 minutes where it
said on every sync. Needs desktop 14 like the rest of Find in Spam; `clean-rules.test.mjs` tests it, the reviews' findings too (a 5-day lock,
a sync skipped during a sleep, a sync's 7 days after a 10-day sleep, an inbox moved to another mailbox, a copy saved twice
whose sync fails, and every copy failing), and fails if the newest page has no `spamMovesTick`. Nothing gains a field.

From 1.9.138 the seller's own FAFO can **Send to buyer** (the owner's request, 2026-11-06; the worker section above): the Orders
selection bar's button (`orders-send`, only where `canShare`: `isPremiumOwner()`, the FAFO that sends order alerts, on the desktop
or the web, with `sellerLic()`) opens `openSendToBuyer`: the buyers from `GET /alerts/buyers` (`loadShareBuyers`, asked again each
time it opens, the last list shown meanwhile and kept if that fails; emptied at lock) with a search, the one the orders were sent
to or their address is remembered for picked to start with, "Sending adds nothing to their invoice", and "Also send future
orders shipping to this address" (ticked to start with, the owner's choice; it says any unit counts and to leave it off for a
package forwarder or a building other buyers ship to), which says when an order moves to another buyer (that FAFO keeps what
it got) or an address was another buyer's; **Stop sending** for orders already sent. Orders from the seller and ones with no
number can't be sent. Orders gain `shareTo` (`{id, name, by:"hand"|"addr", at}`, or `{off:true}`, also when the worker says a
remembered address's order is on an account given to another buyer) and `shareTold` (`{id, steps, det}`: what that buyer was
sent), and settings gain `buyerAddrs` (`{"<address key>|<buyer id>": {key, id, name, addr, at}}`, merged per entry by
`syncMerge`, as `spamMoves`; remembering one again for the same buyer keeps its first `at`) and `sellerDetSince` (below), which
1.9.112 syncs as they are. `reportSharedOrders` (25 seconds after unlock, every 5 minutes, 3 seconds after each email sync's order
alerts went, and the orders picked at once after Send) sends `sharePlan`'s events a buyer at a time, up to 100 to a request (an
order's never split), each with its `account` (`sentTo` or inbox), `auto` (a remembered address's) and `dates`
(`shareDatesOf`), and marks each order by the worker's `res` (`shareMark`): its placed and current step once, and its step again
when its ship-to or tracking changed (`shareDetOf`); a new buyer starts over. One run at a time (`SHARE.running`; another waits
for it, and each request gives up after 20 seconds, `shareTimeout`). Except after Send, and only with something to send, it waits like `pollSellerAlerts` for a copy that has caught up with the online one (`shareWait`,
`sharedOrdersSynced` from `syncExclusive`: a copy behind may not know of a Stop sending or an address forgotten elsewhere), and
for a window, email sync or the order alerts (`OALERT.busy`), so an order on a slot's account reaches its buyer with the slot's
profile. A buyer the worker refuses (400, 404, 410) is noted (`SHARE.err` {why, at}, the row's pill says "Not sent to …") and
left an hour (`SHARE_REFUSED_MS`; Send asks at once), and the rest go on; a 403 checks `refreshPremium`; a 5xx, 429 or no
connection stops until the next run. The row says "Sending to …" until it went, then "Sent to …". Send's toast counts
the orders already on that buyer's page with nothing new as there. A remembered address's order the worker refused as another
buyer's (`shareTo` `{off, why:"other"}`) isn't preselected for that address's buyer, the window says so, and "Also send
future orders" then starts unticked. An order goes to a remembered
address's buyer (`shareTargetOf`) when FAFO added it, or it was placed, from the day the address was remembered, while it's
remembered for one buyer only; remembering one again keeps its first `at` only while no other buyer had it (orders waiting
between two buyers stay waiting), and writes `set` (now), so it's an edit another device's older × doesn't undo; taking one of two
buyers off an address (×, Stop sending: `dropBuyerAddrs`) starts the other's from now, for the same reason; such an entry
(`strict`, kept when that buyer is sent another order there) only takes orders FAFO adds from then on, not one placed earlier that day, and Stop sending's toast says who still
gets the address. `shareAddrKey` is
careful, since a missed match only waits for the seller and a wrong one is another buyer's order: line 1 is the part that starts
with a house number (not "2nd Floor") and has a street type, else the only part that starts with one and has more than a unit after
it (100 Broadway, 350 S 400 E, FM 529; not 12 B, 2 Fl or Apt 4; a company or unit line before the street isn't taken for it, and two untyped ones give ""), a PO box
or HC box whole, a rural route with its box (RR 2, Box 15; without a box ""); for a street address, the city goes in the key
(Riverhead and Flanders share NY 11901 and its street names), with `JIG_CITY`'s Saint/St, Fort/Ft and Mount/Mt written one way,
and in Puerto Rico (PR, or a ZIP starting 006, 007 or 009) the urbanization, since streets and house numbers repeat inside a ZIP
(without one ""); dots inside words out (Bl.dg) and a bare number after a unit on line 1 (Lot 5 219) with it, then a unit at its end
(`SHARE_UNIT_AT_END`: its word then a space, # or number, or # alone, with a number or one letter; never a word like Lot Rd nor a
type like Fls), only when a street type, or a grid address (350 S 400 E), is left before it (not 12000 N RM 620, a Ranch to Market road); its words (letter-letter
hyphens split: Farm-to-Market) after the house number with the street type (Publication 28's spellings folded together,
`SHARE_TYPE`; one right after the house number is the street's name unless a number follows), direction (not one that is the
street's whole name, with only directions after the type, as Jig decides: N St and North St are two streets, while W Avenue K
folds its W and keeps its K) and a numbered street written one way (`JIG_DIRS`, `jigOrdinal`), and a
last bare number or letter (`SHARE_UNITISH`: Jig for Pokémon Center's, or a
unit written bare) after a street type that follows the street's name dropped, but never after a road's or highway's
(`SHARE_ROAD_TYPES` Rd, Loop, Spur, Pike, Tpke; `SHARE_ROUTES` Rte, Hwy, Fwy, Expy: County Road 12, Lee Road 379, Lake Rd
54-56 and Maple Loop 5 are all their own; a bare number after a road's own number goes), nor a numbered lane's or drive's
(`SHARE_NUMBERED`: Fire Lane 12, Private Drive 155, County Ln 4); then the 5-digit ZIP; "" when it can't be
read that way. Every way Jig for Target (`jigChoices`) or Jig for Pokémon Center (`pkcForms`) writes a building on a street with
another type has its key (the test runs both); on a road, a highway, a street with no type (Broadway) or one named by a
direction alone (North St), Pokémon Center's bare number on line 1 keeps a key of its own, so those orders wait. Settings → **Orders sent to buyers** (`sentBuyersSectionHTML`) lists the remembered addresses with ×
(`share-forget`). On the buyer's FAFO, `applySellerAlerts` takes `update` rows (for an order it has), the slot's profile when
the order has none, and each step's date from `dates` (else when the alert came; the worker's, kept as first sent, also puts
right one a page before 1.9.138 took from when the alert came), and `sellerDetailsApply` puts in, on every row and after every
merge and at unlock (`sellerSentPass`, from `oneStoreRun`, with each order's own `o.sellerSent` {shipTo, shipAddr, trk, mine} as
the row): the ship-to name and address the seller changed while the order still has the seller's (a clear too), or where
they're empty on an order with no `sellerSent` for them (a whole-unit merge took an older page's copy), so one the buyer cleared
stays clear, never over what the buyer typed; the seller's tracking numbers, so one a sync merge dropped comes back, but for those
the buyer took off in the order editor (`o.trkOff`, which its save notes on an order the seller sent details to; such a number is
taken off again whatever a merge did, and kept off until the seller sends it again after dropping it); ones the seller took off
go (not one the order had first, `mine`); a carrier the seller corrected (not one the buyer changed); the seller's in their order
and then the buyer's own; details don't move `updatedAt`. The order editor leaves `tracking` as it was when its number and
carrier are as they opened (a save elsewhere then never takes back the seller's numbers, nor re-detects their carrier). A page
before 1.9.138 can't note a removal: a seller's number taken off there comes back until it updates. Rows asked
again from `sellerDetSince` that some device already read (at or before `sellerSince` less the overlap) bring only details, the
profile and dates (`applySellerAlerts`' `seenBefore`): nothing is added, moved or notified again. All from the worker, so every
device ends up the same. A change with no new step redraws with no notification (`news.changed`). Pages before 1.9.138 move
`sellerSince` past the `update` rows they skip, so the buyer's FAFO also asks from `settings.sellerDetSince` (synced; the newest
seen by a 1.9.138+ page, from `SELLER_DET_FROM`, 2026-11-06, the first time) when that's older. The pill "From your seller" says
"Your seller placed this order for you and sent it to your FAFO". `.github/scripts/send-to-buyer.test.mjs` runs the SHARE-START
block, the Jig code, `reportSharedOrders` against a pretend worker, `pollSellerAlerts` and `applySellerAlerts` (on pull
requests; it fails if the newest page has no SHARE-START), and `sync-merge.test.mjs` the merge of `buyerAddrs`.

From 1.9.139 the store's emails about the orders sent to a buyer are **forwarded to that buyer's inbox**, and the buyer's
order shows **the account it was placed with** (the owner's request, 2026-11-07, the worker section above). Send to buyer has
"Forward the store's emails to" (`#sb-fwd`, the buyer's email address, kept per buyer in the synced setting `buyerEmails`
{buyerId: {email, name, at}}, merged per entry by `syncMerge` as `buyerAddrs`; empty takes it off; what's typed is for the buyer
picked when it was typed, so picking another shows that one's own), and Settings → Orders sent to buyers lists them with ×
(`fwdSectionHTML`, `share-fwd-forget`). Forwarding needs desktop 15 (`CAN_FORWARD`: the v1.9.139 download's
`findOrderMail(cfg, [{no, since}], others, {skipFrom, skip})` and `forwardMail(cfg, items, to)`; an older download says to get
it, and the web version says the desktop forwards them). The desktop app finds an order's emails by its number as
`trashOrderMail` does, in the main folder (All Mail on Gmail, never Sent or Trash) and Spam, the newest 3000 candidates, their
headers first: only the store's own emails go, never one FAFO forwarded (`X-FAFO-Forwarded`), one sent from that mailbox or
from a buyer's address (`skipFrom`), a reply ("Re:" and other languages'), an auto-reply or a bounce (`notStoreMail`:
mailer-daemon and postmaster, `multipart/report`, `Auto-Submitted: auto-replied`, X-Autoreply, subjects like "Automatic reply"
or "Undeliverable", In-Reply-To or References naming a forward, whose Message-ID is `<fafo-fwd.…>`), and ones the buyer has
(`skip`: their ids) are never downloaded, so a run reads only what's new (Gmail stops IMAP for a day past 2.5 GB). The rest are
downloaded and kept only when the number is a whole word in one and no number of an order not going to that buyer is
(`others`), and not when the whole email quotes a forward (a bounce), which is answered as `checked`, so the page passes it in
`skip` until FAFO restarts or locks (`FWD.checked`); one left for its numbers isn't, as that can change. Each has an id from its Message-ID (`mailKey`, 24 hex); the
newest 500 are answered, oldest first (`partial` when there were more: the page searches again in a minute). It forwards the
ones picked, by folder, UID and UIDVALIDITY (an email whose folder was rebuilt or that's gone isn't sent), from that mailbox
over SMTP with the same app password (`smtpServers`: the provider's server, or smtp. for imap. on 465 then 587; `nodemailer`,
one connection and sign-in a call), as a mail app's Forward writes it: "Fwd:", the original's From, Date, Subject and To, then
its own HTML, styles and inline pictures (`forwardOf`), with "Forwarded by FAFO from your seller's inbox." as the first line of
its text (`FWD_NOTE`). A sending limit (Gmail's daily quota, 421 and 45x answers), the buyer's address refused, a sign-in or a
connection failing stops the rest of a call (`smtpStops`; a limit, also at sign-in, is `limited`, and the page leaves that
mailbox an hour, `FWD.hold`), while one email the server won't take doesn't. `forwardSharedMail` (`fwdRun`; a minute after unlock, every 15
minutes when no run read the mailboxes in the last 12, 30 seconds after each email sync, and after Send for the orders picked)
plans with `forwardPlan`: each order sent to a buyer with an email (`shareTold` for its `shareTo`, a number to search for, the
mailbox it came to, `o.inbox`), from placing until a week after it's delivered or canceled (and within 120 days; an order
picked in Send to buyer whenever), newest first, one search per buyer and mailbox (`forwardScope`: the numbers of every other
order, and of orders deleted or canceled and deleted, are `others`, and an order whose number another order has too waits);
skips what that buyer had at that address (`o.fwd` {to, dest, ids}, `forwardFresh`, `forwardHad`; `dest` is `fwdDest`, a
hash of the address, so a new buyer or a corrected address starts over), claims the rest with the worker ten at a time (so FAFO
closing mid-send sends few twice), forwards the claimed, then says which went (`forwardMark` notes them, and ones another
computer sent). Before each claim and each send it checks again that the orders are still that buyer's and the address the same
(a Stop sending, another buyer or × meanwhile stops it). Except after Send, it waits for email sync and Clean emails, and like
`shareRun` for a copy that has caught up with the online one (`fwdWait`, run again from `forwardSynced` in `syncExclusive`),
which knows of a Stop sending or an address changed on another device. It holds update restarts (`ORDER_MAIL.busy`), stops when
locked, leaves a buyer the worker refused (400, 404, 410) an hour, and a mailbox it can't read or a server that won't send is
noted for that buyer (`FWD.err`, on the row's pill and in Settings). The row's tip says whether the order's emails go, by
`forwardPlan`'s rules, or why not. The account goes in what Send to buyer sends (`shareAcctOf`, kept as `shareTold.acct`, apart
from `det`, so a seller's 1.9.138 device syncing the same vault, which compares `det` in its own format, and a 1.9.139 one
don't send each other's orders again and again; an order sent before goes once more with it), and the buyer's FAFO shows
"placed with …" by From your seller (`o.placedWith`, from the rows' `account`). The buyer's FAFO leaves a forward (its text
starting with `FWD_NOTE`, `FWD_NOTE_RE`) out of the orders its own email sync adds (`emailsToRows`), as the order comes with the
seller's alerts, and an order it had added before (a page before 1.9.139, or typed in) becomes the seller's (`fromSeller`) when
an alert with an account comes for it (only Send to buyer's rows have one: the seller's own FAFO gets alerts for its own slots'
accounts, and its orders stay its own), unless that account is the order's own (`sentTo || inbox`: an order on the buyer's own
account stays theirs, and billed as theirs). Orders gain `fwd` and `placedWith`, `shareTold` gains `acct`, and settings
`buyerEmails`, which 1.9.112 keeps. `send-to-buyer.test.mjs` runs the plan and the run against a pretend desktop and worker,
and `desktop/test/forward-mail.test.cjs` the desktop's side against a pretend mail server and nodemailer's in-memory transport.

From 1.9.140 Clean emails also clears Target's "Enter code 557017 to sign in to your Target.com account" and "Your Target.com
password reset code is 123456" (the owner's request, 2026-11-08, with a screenshot of their inbox: "Add these to the clean out
email list"), as 1.9.134 does Riot Games' and Best Buy's: a third entry in `CLEAN_CODE_DROP` (any target.com address, under the
name "Target", and only those two whole subjects, with the code's digits or the Clean page's dots), so "Target" joins the codes'
scan's survey senders (`CLEAN_CODE_FROM`). That scan hands back everything named "Target", orders too, and `cleanAddCodes`
takes only the codes; the rest stays the other scan's, as before. Auto-clean leaves each an hour first (`CLEAN_CODE_WAIT`), one
row per kind on the Clean page ("Enter code •••••• to sign in…"), and `CLEAN_RULES_KEY` changes, so auto-clean looks back 30
days once. `SPAM_KEEP` still keeps sign-in codes in other words. Like 1.9.134's forwards, a Target code forwarded under its own
subject ("FW: Enter code …") is kept in the Inbox (the app's own subject check), but in Spam with Clear all of Spam on, where the
app's Spam rule doesn't keep that wording, the codes' scan hands it back like Target's own and it goes too.
`clean-rules.test.mjs` has Target's codes (straight and by Hide My Email) and what stays (orders and shipping from the same
address, "password was changed", a look-alike, a forward, a reply from guest services) when the newest page has them
(`HAS_TGT`). Nothing gains a field.

From 1.9.141 auto-clean (and Clean emails from the phone) moves Target's codes on the run that first sees them, with no
hour's wait (the owner's report, 2026-11-09: "it scans, finds it but doesn't delete automatically"; asked, they chose "Right
away" for Target's). The hour counted from when this FAFO first saw each code, so after restarting into 1.9.140 codes already
hours old waited another hour, which looked like nothing happening. Target's `CLEAN_CODE_DROP` entry has `wait: 0`, and
`cleanCodeSort` goes by `cleanCodeWaitOf` (the smallest wait of the entries a group matches, `CLEAN_CODE_WAIT` when an entry
has none), so Riot Games' and Best Buy's keep their hour. `CLEAN_RULES_KEY` doesn't change, so there's no new 30-day look-back.
`clean-rules.test.mjs` expects Target's codes at once when the newest page's entry has `wait:0` (`TGT_NOW`). Nothing gains a
field.

From 1.9.142 the app has **Interests** (the owner's request, 2026-11-12; the worker section above).

- **Where it shows:** between IMAP and Submit in the sidebar, and before Submit in the phone's tabs. Every buyer whose
  vault has a license key sees it (`interestsShown`).
- **Getting the list:** `refreshInterests` asks `GET /interests` at unlock, when Interests or Submit is drawn and the
  list is 10 minutes old, and every 10 minutes while Interests shows.
  - The last list is kept per device in `orbit-interests` (`{h, rev, owner, items, at}`, `h` a hash of the key). Erase
    vault clears it.
  - Other tabs follow it, and a failed ask keeps it.
- **The view** (`renderInterests`): a section per set, in the order sets first appear, with "Other" for products that
  have none. Each section has Tick all, which acts on the products the search shows.
  - Each product is a card: its picture (from the license server; the store's mark when there's none or it doesn't
    load), name, description, store and SKU, and "Run this on my profiles".
- **Ticks** are the synced setting `interestPicks`: `{"<store>:<sku>": {on, at}}`, with an untick kept as `on:false`.
  - `syncMerge` merges it per entry, as it does `buyerEmails`. 1.9.112 syncs it as it is.
  - The sidebar's badge counts the ticked products that are on the list.
- **Submit** sends `interests` with the batch (`interestsFor`): every SKU ticked for the batch's stores, the cached list's
  first and in its order. The worker keeps only those on its current list, so a cached list that's out of date or empty
  loses nothing. A buyer's ticks reach the owner only with a batch that has new slots for that store, and Submit's panel
  says so (`interestSubmitLine`: "…go to your seller with the next Target slots you submit").
- **Interests answer 503, not 401,** for a key made by hand while the worker can't read GitHub's list, as /premium does.
  The page then keeps its last list.
- **The owner's FAFO** (`owner`) has Edit list:
  - Add products (`openInterestAdd`, `interestFromLine`) reads a Target link's SKU and the name its address gives, a
    Pokémon Center link, "SKU name", or a SKU alone. Then `interestFindPics` asks `/pictures/find` for each new product's
    TCGplayer match.
  - Edit (`openInterestEdit`) changes the name, description, set and store. A picture can be found on TCGplayer, or
    pasted, dropped or chosen, then uploaded through `pictureFromBlob`.
  - Remove takes a product off.
  - One save goes at a time: Edit, Add, Remove and the pictures found after Add each wait for the one under way and
    take the slot as they go (`interestSaveSlot`), then save onto the list as it is (`interestsPut`). Each save sends
    the rev it was made from, and a 409 reloads the list. A window closed while it waits saves nothing.
- **Tests:** `interests.test.mjs` runs the page in Chromium against a pretend license server. CI installs Playwright for
  it.
- **Also in 1.9.142, the auto-clean fix** (the owner's request, 2026-11-09, from CLAUDE.md's "Fix with the next page
  release"):
  - Auto-clean set to one inbox that's been deleted cleans all of them and saves All inboxes. Before, it did nothing and
    said nothing.
  - One that's still there but has no password doesn't switch: the Clean page says it can't sign in to it, and the
    Inboxes menu shows it, so the inboxes the user chose to leave alone aren't cleaned.
  - Delete inbox puts auto-clean back on All inboxes when it named that inbox.
  - With no inbox to clean, a run says so on the Clean page.
  - `clean-rules.test.mjs` covers it.
- Settings gain `interestPicks`.

From 1.9.143 the owner's Add products on Interests reads a **drop list** pasted from a restock tracker (the owner's
request, 2026-11-12, with Friday's 24 products; the worker adds the 13 that were new, above).
- **Blocks:** a name line and `SKU: <number>` (or TCIN, any case, with or without the colon or #: `INTEREST_DROP_SKU`).
  Retail, QL, Stock and a tracker's other `Key: value` lines (`INTEREST_DROP_KEY`) are read and left out, as the owner
  chose cards show neither. Links and "SKU name" lines can be mixed in (`interestsFromText`).
- **A SKU line's name:** the words after its number (`interestSkuName`; not a stock word, `INTEREST_SKU_STATUS`, a store's
  name or the tracker's next field), else the nearest plain line above it, back to the SKU line before. A tracker that
  writes the SKU line first is read that way: when more SKU lines have a name right under them than right above, each
  takes the first line under it. A line that's a product of its own (`interestOwnLine`) is never a name, and a name with
  tracker lines but no SKU line counts as couldn't be read.
- **Names** are written as the list writes its own (`interestDropName`): no "Pokémon TCG:"; no "Mega Evolution —" in front
  of a set's product (kept for the series' own products, `INTEREST_DROP_KIND`); no tracker tag such as "— New Drop"
  (`INTEREST_DROP_TAG`); "— Styles May Vary" as "(styles may vary)" and any other dash as ": " ("30th Celebration
  Ultra-Premium Collection: Night").
- **Sets** ("by set, as now", the owner's choice): each new product goes in the set on the list that its name has
  (`interestSetFor`: never one inside another, then the one latest in the name, the longest on a tie), else the Set box's.
  The preview lists up to 50 new products with their sets (`INTEREST_ADD_SHOWN`), and pictures are looked up for 20 at a
  time, where it was 8 (`INTEREST_FIND_MAX`).

Also from 1.9.143 **Invoice offers only the plans the worker's `plans` names** (`billMonthlyOffered`; an answer without
`plans`, from an older worker, offers both), so the owner could bring the monthly plan back from the worker alone.
- With the monthly plan gone (the worker section above), a buyer with no plan sees Pay per checkout alone, at the worker's
  price ("Your seller charges per checkout. Until you choose it, Submit stays off.").
- Nothing offers the monthly plan or its extra 15 slots: Invoice, `planLimitDialog`, Submit's slot meter, or
  `billingBlockDialog` (titled "Choose pay per checkout first").
- A monthly plan with no subscription counts as none (`billPlan`). A subscriber keeps Cancel plan and Pay now, with no
  extras or Keep my plan.
- Buttons drawn before the change say the plan isn't offered any more (`billMonthlyGone`).
- `orbit-billing` gains `plans` and `sub`. `.github/scripts/billing.test.mjs` runs Invoice against a pretend worker.
- Nothing gains a field.

From 1.9.144 Invoice says checkouts are **due every Sunday** and shows **Friends and Family's invoice** (the owner's requests,
2026-11-12 and 2026-11-13; the worker section above).
- **Due dates:** with the worker's `prices.dueRule === "sunday"` (`billSundays`), due dates show in Eastern time ("Sun,
  Nov 15": `billDueDay`, 1 ms back so the stored Monday 00:00 reads as Sunday; `billDueAt` picks it or `billDay`), in the
  Due by column (titled "Due by the end of Sun, Nov 15, Eastern time"), the new-checkout notice, Submit's note and the
  day's reminder (`billDueWhen`: "Sun, Nov 15, 11:59 PM EST"), and the plan card and footer say "due by the end of the
  Sunday after it (Eastern time). From Monday it's overdue and Submit turns off until it's paid." (`billDueRule`). An
  older worker's answer, with no `dueRule`, gets 1.9.143's dates and "due 3 days after it".
- **Friends and Family who pay** (`family` and not `exempt`): the pay per checkout view headed "Friends and Family · $5 per
  checkout", with no plan cards or monthly plan; `billPlan` reads them as pay per checkout whatever `plan` says. A live
  subscription shows "Monthly plan · paused while you're Friends and Family" with Cancel plan (`then:"checkout"`). An answer
  with `exempt: "family"` (a worker before 1.9.144's, which didn't charge them; 1.9.144's never sends it) is "Nothing to
  pay", as before.
- The owner's Settings → Billing says Friends and Family always pay $5 per checkout (from `prices.family`) and that their
  own FAFO is never charged.
- `BILL_PRICES.checkout`, used only until the worker answers, is 1000 ($10).
- A checkout still to pay at another price than the buyer's now (one from before the move to $10, which keeps its amount)
  makes the line under the invoice say "Each new checkout is $10 (ones already on your invoice keep their price)", so it
  doesn't contradict the rows above it.
- `orbit-billing` gains `family`. `billing.test.mjs` covers the Sunday wording and dates (in Tokyo's time zone too),
  Friends and Family who pay and ones not charged (`exempt: "family"`), and an older worker's answer. Nothing gains a
  field.

From 1.9.145 FAFO has a **setup guide** (the owner's requests, 2026-11-13: "Can you create a step by step instruction on how to
set up and submit a profile. Like a walk-through that ask if they need help setting up their profiles", and on how a profile
checks out: "if they use their own account they have to provide me with their imap access and they have to send the it
manually to my discord. If they choose "use assigned accounts" then they do not have to. They won't have access to the email
and will only be able to see updates through fafo").
- **Never a window:** `#guide` (`role="region"`, "Setup guide") is a fixed element in `#app` (so locking removes it), bottom
  right, 360px wide, at most `min(70vh, 560px)` tall with its own scroll; on phones (≤ 900px) the screen's width less 12px a
  side, at the bottom, at most `min(60vh, 520px)` and short enough to leave 120px of the page under the top bar (two rows
  there; `--guide-top`), also when lifted, but never under 160px. z-index 40: under windows, menus and toasts, over the
  selection bar, and lifted above that bar while it shows (`pageRoom`, which `renderBulk` now calls, sets `--guide-lift`,
  `--guide-top` and the room under the page for both). Minimized, `#guide` is `.guide-pill` and its button `.guide-pill-btn`
  (sharing a class gave the container the button's padding and dot). While the open panel has more under its bottom edge (a
  phone's step 1 is taller than it), a fade there says More below (`.guide-more`: sticky, no height, no clicks; `guideMore`
  hides it at the end). It's never an `openLayer`, so sync, seller alerts,
  pictures and update restarts never wait for it; it never takes the cursor (a redraw under the cursor keeps it in the guide),
  and Escape with the cursor in it minimizes it. Its buttons are `data-act`s the page's click handler runs (`guide-yes`,
  `guide-later`, `guide-never`, `guide-open`, `guide-min`, `guide-close`, `guide-go` with the step, `guide-skip`, `guide-done`;
  `guideAct`). `paintGuide` draws it from `render()`, from `persist()` (`guideSoon`), and from what changes without them:
  `billApply`, `interestsApply` (both guarded with `typeof`, for tests that run parts of the page alone), the premium answer
  and a sync round.
- **When it asks** (`guideAskNow`: 1.5 seconds after unlock, after each sync round, and when the premium answer comes in):
  "Need help setting up your profiles?" with Walk me through it, Not now and I know how, only in the vault itself (`MODE`),
  once the first sync round is in (`!SYNC.oneStoreDue && !SYNC.busy`, as the invoice's notices wait), for a buyer
  (`guideBuyer`: not `isPremiumOwner()`, `orderAlertsOn()`, `billOwner()` or the Interests list's owner; with a key whose
  `/premium` hasn't answered yet it waits for that answer; a vault with no key is a buyer), who never submitted (no `S.subs`
  entry but `unsent` ones, and no name typed in Submit's window, `S.submitName`, synced, which every Submit saves (Request more
  slots too): one who submitted before 1.9.145 and has pulled every slot since has no slot left; `guideSentBefore`), with
  nothing in the setting below and not snoozed here. The card is small (340px wide) and never a window.
- **State:** per device, `orbit-guide` in localStorage `{open, min, later}` (in memory when storage throws; Erase vault clears
  it): Not now sets `later` 24 hours ahead. Synced, the setting `guide` `{off, done, sent, skip:{interests}}` (times in ms): I
  know how and Close (×) set `off` ("You can open the setup guide any time from Profiles or Submit."), Close guide sets `done`,
  `sent` is set by a successful Submit or the first time the guide sees a submitted slot or `S.submitName` (after the first
  sync round), so it stays after the slots are pulled.
- **Steps** (`guideState`, from the vault each paint; numbered as shown; the current one is the first not done, and one step's
  text and buttons show at a time, the current one or one whose row was opened): 1. Make your profile (done when a profile has
  a store; Make a profile switches to Profiles and opens New profile, Import profiles is the page's own; its text explains Use
  Assigned Account and your own account in the owner's words); 2. Check it's Ready to submit (a profile with a store and no
  `profileProblems`; otherwise "<name> isn't ready yet: <its pill's words, `profileIssueWords`>" with Fix it, which opens it);
  3. Pick what your seller runs (optional), while `interestsShown()` and the list isn't known to be empty (a ticked product, or
  Skip), and only before the first Submit unless ticked or skipped: a key typed in Submit's window only shows Interests after
  that Submit, and a seller may add products later, either of which put it back as the current step ahead of the approval;
  4. Choose how you'll pay, while Invoice shows and payments ask this buyer (`billPlan`; the worker's price when it gives one);
  5. Switch it on and submit (`sent`, a submitted slot or `S.submitName`; in a browser with no key it says Submit asks for the
  license key the first time); 6. Wait for your seller's approval, once 5 is done (its text says orders on an assigned account
  show up in Orders on their own, and on the buyer's own account the desktop app adds them when it syncs that inbox, which the
  web version doesn't; done with a slot at Success, or `done`). All done: "You're all set" with Close guide. The panel heads
  "Setup guide" with "N of M done", minus and ×; minimized it's a pill "Setup guide · N of M".
- **Highlights:** what to press next pulses with an `--info` ring (`--guide-ring`, darker in the light theme; no animation with
  reduced motion) by a name on `<html>` (`data-guide-hl`: `new-profile`, `slot` (the first three switches), `submit`, `plan`,
  `interests`), since `#main` is drawn again on every change. It goes on the next click on what it rings, when the current step
  changes from the one it was set on, or after 12 seconds; Go to Submit rings the switches while none is on, and switching one
  on moves it to Submit, without scrolling (`guideHl`'s `still`: the buyer may be switching on more). What's ringed is scrolled
  to the middle of what nothing covers (`guideScroll`): under the top bar, and above the guide when it's beside them and the
  selection bar (in the middle of a phone's screen it was under the guide); the first three together when they fit there (a row
  of Interests' ticks), else the first. The one of them with the keyboard's focus keeps an `--ink` ring, so it can be told from
  the others.
- **Setup guide** buttons on Profiles (before Import profiles) and Submit, in every vault (the owner too, to see what buyers
  see), open it as new (`off` and `done` taken off).
- **The profile editor** (`retCfgHTML`), but not in the seller's own FAFO: Use Assigned Account adds "You won't have access to
  this account's email: you'll see your order updates in FAFO.", and Target's Store login and Pokémon Center's own email
  said the seller needs this email's IMAP access (the email and its app password), sent to them on Discord by the buyer:
  FAFO didn't send it. From 1.9.147 FAFO sends it with Submit, and the notes and step 1 say so (1.9.147 below).
- **Tests:** `walkthrough.test.mjs` runs the page in Chromium against a pretend license server (the question, Not now and I
  know how across lock and unlock, Walk me through it with a profile made in the editor, the rings, Interests, Invoice, Submit
  and the approval with a key, the seller's own FAFO, the editor's notes, a phone with the selection bar, Escape), and what the
  review found: a vault that submitted before (`S.submitName`) with no slot out; a first Submit with the key typed in Submit's
  window, after which Interests shows; one pill, no second dot; the seller's FAFO known only by the premium answer, and by
  order alerts, with every way `#guide` showed recorded (a MutationObserver), so a question shown for a moment counts;
  `/premium` slow on a device with no answer kept (`forget()`), for the seller (never asked) and a buyer (asked once it
  answers); a 375 × 667 phone, where what's ringed must be under nothing (`elementFromPoint`) and a slot switched on doesn't
  scroll; Interests' three ringed ticks in a 1366 × 650 window; a 360 × 640 phone with the selection bar; a keyboard's
  focus on a ringed switch; and More below on a phone (gone at the panel's end, none on a desktop where step 1 fits). CI runs it after the Invoice plans. `billing.test.mjs` and `interests.test.mjs` set `orbit-guide`'s
  `later` far ahead, so it doesn't ask there.
- Settings gain `guide`, which 1.9.112 syncs as it is.

From 1.9.146 FAFO's own buttons for a new download give the file **with its version in its name** (the owner's request,
2026-11-13; "The version in the download's name" above: releases carry `FAFO-Windows-<version>.zip` and
fafoaco.com/download gives it). It shipped after `name_latest` had named v1.9.139's zip, so its release note was true at
once.
- `updAction("upd-get")` (the lock screen's Get it, the top bar's New version and every Get the newest FAFO button) opens a
  signed update's `installerUrl` first, as before, else `appDownload()`: `https://fafoaco.com/download` (`SITE_DOWNLOAD`),
  or `APP_DOWNLOAD` (GitHub's latest `FAFO-Windows.zip`, as before) on a device that reaches the license server only at its
  old address (`LICENSE_RELAY === RELAY_OLD`: a network that blocks the new domain blocks fafoaco.com too), decided at the
  click. The web version offers no download, so nothing changes there.
- **Tests:** `download.test.mjs` runs the page in Chromium (in CI after the setup guide's): Get it on the lock screen, a
  signed `installerUrl` (https only), the old address (`relayUse`, and the page's own look with the new domain blocked, also
  after a reload, as it's kept 6 hours), and the top bar's New version once unlocked. It fails if the newest page has no
  `appDownload`.
- Nothing gains a field.

From 1.9.147 Submit sends the seller **the inbox access of the buyer's own accounts** with the slots (the owner's request,
2026-11-13, the worker section above: "during submission only", "email - apppassword format", "same where all the slots
go"), where the buyer had sent it on Discord themselves (1.9.145's notes said so).
- **Which inbox** (`slotInbox`): only a slot on the buyer's own account, never Use Assigned Account (`asksSeller`). A store
  login's inbox (`inboxById(l.inboxId)`, or for a login with none linked, or one that's gone, the inbox saved for its email,
  `savedInboxFor`), or for Pokémon Center's own email (mode `email`, its checkout email, else the profile's, as `slotEmail`)
  the inbox saved for that address: the same address, else the same mailbox (`mailboxKey`: a +tag, a Gmail dot version).
  A checkout email that forwards to another inbox (a Hide My Email alias, a catch-all domain) has nothing to link it to
  that inbox, so the buyer sends that one on Discord (the review of 1.9.147; below).
- **Never from the seller's own FAFO** (`imapOwnFafo`, as the setup guide knows it, `guideBuyer`: it sends order alerts,
  or its `/premium` answer, billing or the Interests list says it's the owner's): its own batches bring no inbox access
  (the review of 1.9.147: they posted the owner's own app passwords), but for its Costco slots' logins' lines from 1.9.160
  (below), its Submit window says nothing of it, and Store logins, IMAP and Settings don't say a seller gets one. An answer that changes it redraws Settings, Store logins and IMAP
  (`premiumApply`).
- **The file** (`slotsFiles`): per store with a line, `{store, storeKey, kind:"imap", text}` after its logins file (or its
  AYCD list), one `email:app password` line per inbox (`imapLineOf`: the inbox's email without its +tag, `baseMailAddr`,
  as a mail server takes it to sign in and as the login editor and inbox guide fill it in, since Add inbox keeps a tag
  typed there; and its password as FAFO signs in with it, `cleanAppPw`), CRLF between, in the order the store's slots go
  out, each inbox once by id and by mailbox (`slotImapLines`). An inbox with no app password, or one that couldn't go on one
  line as the worker takes it (a line break, over 200 characters: the worker would refuse the whole batch), gives none. The
  sealed code (a recipient set by hand) is unchanged, and still carries each login's inbox (`loginOut`).
- **Submit's window** (`imapSubmitNote`, only when the slots go to the seller's channel, `viaCSV`): "Your inbox access for N
  of these slots (each inbox's email and app password) goes to your seller with them, so they can follow your orders."
  (`#ss-imap`; "this slot … with it", "these N slots"), and for own-account slots it has none for, a warning, never a
  refusal: "N slots have no inbox app password saved in FAFO (Pokémon Center: Sam P3; Target: Sam T3), so your seller can't
  follow those orders: add it in Store logins." (`#ss-imap-miss`; the stores' names only when the batch has more than one,
  six names at most, then "and N more"), adding, when one of them is a checkout email, "If a checkout email forwards to
  another inbox, send your seller that inbox's email and app password on Discord yourself."
- **What says FAFO doesn't send it** now says it does: the profile editor's notes (`GUIDE_IMAP_NOTE` on a Store login, "It's
  the inbox saved on the store login: make sure it has its app password."; `GUIDE_IMAP_NOTE_EMAIL` on Pokémon Center's own
  email, "Save its inbox in FAFO, with its app password: Store logins, then Add inbox. If this email forwards to another
  inbox, send your seller that inbox's email and app password on Discord yourself."), the setup guide's step 1, and where
  FAFO said an inbox password is never sent: IMAP's heading (FAFO sends the seller the inboxes' email and app password with
  the slots on your own accounts) and its web note (passwords "leave it only with the slots you submit on that inbox's
  accounts"), Settings → Email import's lock line ("FAFO sends them to your email provider to sign in, and with the slots
  you submit…"), and Store logins' Inboxes line; none of them says it goes nowhere else, as the desktop signs in with it
  and a sealed code carries it (the review of 1.9.147). The web version's Email import says only Sync needs the desktop
  app, and an inbox can be saved on Store logins with Add inbox. fafoaco.com's "Who can see my cards and passwords?" adds
  that for slots on your own accounts the runner also gets each inbox's email and app password (`web-worker/src/site.js`).
- **Store logins** has **Add inbox** (`new-inbox-only`, the inbox editor Settings → Email import had only in the desktop
  app; it saves without signing in on the web), and shows the saved inboxes in a vault with no store logins too, so a
  Pokémon Center own email's inbox can be saved anywhere.
- **Tests:** `imap-submit.test.mjs` runs the page in Chromium against a pretend license server (in CI after the download's):
  the window's lines with and without missing ones, what `/submissions` gets (an imap file per store, its place, its lines
  in order, deduped by id and by mailbox, a login with no inbox linked, or linked to one that's gone, found by its mailbox,
  a Pokémon Center own email's inbox found by its mailbox, an inbox with no app password left out, an address without its
  +tag, app passwords with a line break or over 200 characters left out, Use Assigned Account never; the pretend worker
  refuses a batch as the license worker would), a batch of only Use Assigned Account slots (no file, no line), one slot, one
  store with none saved, a recipient set by hand, the seller's own FAFO (no file, no line, none of the words, back when the
  answer changes), and what Store logins, IMAP and the web Settings say. It fails if the newest page has no `kind:"imap"`.
  `walkthrough.test.mjs` checks the new notes.
- Nothing gains a field.

From 1.9.148 **Costco** is a store for profiles again, on the buyer's own account only (the owner's request, 2026-11-13: "in
Profile, create another store for Costco. Do not give option for "use assigned account" this is specifically personal
account base."). `STORES` always had it (`STORE_TINT.costco`, and the C tile `storeMark` draws: never Costco's logo, which
is a trademark), and 1.9.94 had taken it off the pickers.
- **Pickers:** `PICK_STORES` is Pokémon Center, Target, Costco, so every picker offers it: the profile editor's Store pills,
  Mass edit's Store, Import profiles, Generate's Import, the store login editor, the order and checkout editors and Put in
  profiles' Limit to a store; Duplicate's menu has Duplicate for Costco after Target and Pokémon Center (`osRank`). Send
  accounts (the seller's accounts to assign) never offers it (`skip:loginOnly`). The words by the pickers count three
  stores: the profile editor's "For another store, use Duplicate", Import profiles' and Generate's Import's "or more than
  one" (they said "the other store" and "or both"), and Generate's Import says Target and Costco use your store login.
- **Store login only:** `LOGIN_ONLY = ["costco"]`, `loginOnly(k)` (a store typed as Costco, `other:costco`, too) and
  `wayFor(k, m)`, the mode store k gets when m is asked for. Every place a mode is picked or set goes through it:
  - The profile editor (`retCfgHTML`) has no "How this store checks out" and no Use Assigned Account for Costco: a line
    ("Costco checks out on your own Costco account: pick its store login."), then the store login picker, New and the IMAP
    note as for Target's store login (`GUIDE_IMAP_NOTE`, buyers only). `readStores` reads it as `login`. A Costco slot on
    its login brings that login's inbox access with Submit, as Target's does (1.9.147, `slotInbox`).
  - Mass edit: Costco picked under Store hides "Checks out with" (`#pm-way-row`) and says why (`#pm-way-own`), and `pmPlan`
    puts Costco on `login` whatever was picked: each profile gets the saved Costco login with its email, or waits for one.
  - `fixMode` puts Costco saved on `seller` or `email` on `login` (`loginId`, `email` and `verified` cleared: it waits for a
    login; one on `login` keeps its login), on every way data comes in: unlocking (`sanitizeState`), an online copy merged
    or opened (`syncUnits(sanitizeState(…))`, `syncStartFrom`), Import profiles and codes (`planImport`), and Paste and
    Duplicate group (`copyProfile`'s copies on their own store go through `fixMode` now). Duplicate for Costco
    (`storeEntryFor`) from a profile on Use Assigned Account is on Store login, with the saved Costco login that has the
    profile's email, or waiting for one. Generate's Import onto Costco (`planDraftImport`, through `wayFor` too): Store
    login, linked by email (`linkByEmail`).
  - `asksSeller` is never true at Costco, so Submit never counts a Costco slot as assigned (`slotsFiles`' `assigned`, the
    `stores` line's `seller`, `slotsOut`'s `active`): its slots go as Costco's own AYCD list, slots CSV and logins file,
    like Target's, under its own cap (`capOf`). A page before 1.9.148 can still put a Costco profile on Use Assigned Account
    in its editor (an item's own store stays offered there); 1.9.148 reads it as Store login when it syncs in, and only
    that device would send it as assigned.
  - Submit's window (`imapSubmitNote`) tells a slot waiting for its store login (none linked, or the one linked is gone; a
    Costco one left on Use Assigned Account by an older device too) apart: "1 slot has no store login linked (Sam C3), so
    your seller gets no login or inbox access for it: link its store login in Store logins." (`#ss-imap-nologin`, named as
    `#ss-imap-miss` names them). 1.9.147 counted it among the slots with no inbox app password saved, sending the buyer to
    add an inbox that may be saved already, which waiting Costco profiles made common (the review of 1.9.148). The
    app-password warning keeps the rest.
  - The readiness pill: a Costco profile without its login says Needs a login, as Target's does (with no email yet, as after
    Use Assigned Account, Email to fix comes first, as for Target).
- **Looks:** Profiles' counts strip gives Costco a violet dot (`storeDot`: not Target's red or Pokémon Center's blue; its
  tint `#005DAA` is a blue too). The share image draws its C tile, as for other stores.
- **Setup guide:** step 1 says to pick Target, Pokémon Center or Costco and that Costco is always your own account, with Use
  Assigned Account "(easiest; Target and Pokémon Center only)" and Your own account "(Target or Costco: Store login; Pokémon
  Center: Own email)". Store logins' empty page names Costco accounts too.
- **License worker:** `/submissions` takes the `costco` key as any store's: run in a scratch copy with every port shifted, a
  Costco slot with its login posted `<buyer>-costco-aycd.json`, `-shikari.csv` and `-logins.txt`, and no accounts were asked
  for (`assigned` 0); its own account goes in `billing_accounts` at `costco`, as Target's do. The owner's Billing page now
  adds checkouts there too (the review of 1.9.148: a pasted Costco line was filed as Target, where no buyer had it out):
  `BILL_STORES` (Target, Pokémon Center, Costco) is what Add a checkout's and Paste checkouts' Store offer and take (any
  other value is Target, as before), and `pasteLine` reads Costco in a line as it reads the other two, the store's name
  only outside the line's email (`sam.costco@…` names no store). The e2e test pastes and adds Costco checkouts.
- **Tests:** `costco.test.mjs` runs the page in Chromium (in CI after the inbox access's) against a pretend license worker:
  the editor's pills and Costco's line, picker and IMAP note, saving with and without a login, the pill, a saved vault, an
  import and an online copy merged in (`syncMergeIn`) with Costco on Use Assigned Account or an email, Duplicate for Costco,
  Paste, Mass edit, Generate's Import, the counts strip's dot, the share image, Send accounts, the guide's and pickers'
  words and Submit's files (also with a Costco profile left on Use Assigned Account in memory: `asksSeller` is false for it,
  so it goes as a slot without a login, never assigned), and Submit's window for slots waiting for a login (a Costco one
  whose inbox is saved, a Target one linked to a login that's gone) beside a real missing app password, then that Costco
  slot's inbox access once its login is linked. It fails if the newest page has no Costco in `PICK_STORES`.
  `walkthrough.test.mjs` checks the guide's new words.
- Nothing gains a field: Costco and its modes were already in the data, and no store mode is new.

From 1.9.149 a **license key pasted where an invite code goes** says so, and where it goes (the owner, 2026-11-14, with a
screenshot of the web version's "Fill in profiles for someone": their key in "Code from the person who asked" got
"Couldn't find a code starting with PVKEY1. Paste the whole message you were sent.", and "why am I getting this message on
the website? This is my actual desktop key"; offered a message for license keys there: "yes add that message for license
keys").
- **Recognising one** (`licKeyIn`, beside `licFormat`): the whole text as the license screen reads its box (`licFormat`,
  then the same `/^PVLT(-[A-Z0-9]{4}){4}$/`), so case, spaces and dashes count as they do there, or else a word of it (split
  at anything but a letter, digit or dash), for a key in a sentence. No second format. An invite code (`PVKEY1.`) anywhere
  in the text still wins, and text that's neither keeps the old message exactly.
- **I was sent a code** (`openSubmitStart`): a note under the box (`#ss-lic-note`, `note-warn`, `role="alert"`; `#ss-err`
  stays empty and Continue off), from `licPastedHTML("start", key)`: "That's a FAFO license key, not an invite code. This
  window is for filling in profiles for someone who sent you an invite code (it starts with PVKEY1.).", then where it goes:
  - a browser with no vault: "Your license key goes on FAFO's first screen: close this and choose Enter it instead, or open
    it from here." (on Use this browser only's screen, "…opens your synced vault: close this and choose Open my synced
    vault…"), with **Open FAFO with this key**, which closes the window and opens `openSyncSignIn({key})`: its key box
    filled in as `licFormat` writes it, the cursor in Master password, and the dialog otherwise as it was (`o` counts only
    when it isn't the click event the lock screen's listeners pass, and only in a dialog with a key box);
  - a browser with a vault: close this and unlock it with your master password, and Submit asks for the key if it needs it;
  - claude.ai (`ON_CLAUDE`), with no button: that copy can't reach FAFO's license server, so the key can't be used there:
    open FAFO at app.fafoaco.com and choose Enter it instead on its first screen;
  - the desktop app, with no button: this computer's own key ("so there's nothing to paste: close this and unlock FAFO with
    your master password", or before there's a vault "create your master password, or, if you already use FAFO in a browser
    or on another computer, choose Open my synced vault", which the lock screen offers beside Create vault and which opens
    or makes the license's synced vault, then "You'll find the key under Settings, then License."), another key (Settings,
    then License, Remove from this computer, then enter it when FAFO asks for a license key), or none saved (its license
    screen, when it starts).
- **Submit's Send somewhere else** (`openSubmitTo`): `#st-lic-note` (`licPastedHTML("to")`): "This box is for an invite code
  from someone else (it starts with PVKEY1.).", then, while `canSendToSeller()`, that with the box left empty the slots go
  straight to the seller's Discord channel ("with the license key FAFO already has", or "Submit asks for your license key
  when you send them, and this vault keeps it"); while filling in profiles for someone in a browser (`MODE` "submit", so
  no `canSendToSeller()`), "While you fill in profiles for someone, FAFO doesn't use a license key: leave this box empty to
  download a plain file instead.", as the window's own line says. Save with the key in the box saves nothing and adds no
  "Paste a valid invite code." under the note.
- The key is never in the words (it's in the box already) and never logged.
- **Tests:** `license-paste.test.mjs` runs the page in Chromium (in CI after Costco's) against a pretend license worker:
  `licKeyIn`'s readings (alone, spaces and line breaks around it, lower case, spaces for dashes, in a sentence; not a short
  or long one, nor its words spread through a sentence), I was sent a code on the first screen (the note, its button, the
  key box filled in, Continue asking `/vault/info` with that key, Enter it instead still empty), on Use this browser only's
  screen, and in a browser with a vault (no button), an invite code winning over a key and still starting to fill in
  profiles (and Send somewhere else there), other text's old message, Send somewhere else with no key kept and with one
  (Save, the old message, an invite code saved and removed), a copy on claude.ai (`window.claude` set: no button), and the
  desktop app with `window.pvDesktop` stubbed (its own key before and after there's a vault, another key, none saved, Send
  somewhere else). It fails if the newest page has no `licKeyIn`.
- Nothing gains a field.

Also from 1.9.149 the web version can **test an inbox** (the owner, 2026-11-14, with a screenshot of the web version's saved
inboxes, each with a disabled Test and "Status shows in the desktop app": "how come I can't test the connection while on
the website?"; offered a test from the license worker, with its caveats: "put it in 1.9.149"; the worker section above).
- **The gate:** `inboxTestOn()`: not the desktop app (`!DESK`), on FAFO's own address (`WEB_SELF`, so not claude.ai or a
  file), in the vault itself (`MODE`), with its license key (`sellerLic()`).
- **The request** (`webInboxTest`): through `alertApi` (the Bearer key), `POST /inbox/test` with the address without its
  +tag (`baseMailAddr`), the password cleaned (`cleanAppPw`), the provider's server (`webTestHost`; a custom one's as typed,
  lower-cased) and port 993, as Submit's inbox access sends them (`imapLineOf`). The page's own checks come first and are
  never sent (`webTestPre`: an app password, an address the worker takes, a password on one line of 200 characters at most,
  a server, port 993). It gives up after 30 seconds (`slow`); a status other than 200 is `refused` (with the worker's
  `error` and `limit`), no connection `offline`.
- **The caveat**, said once per device before the first test (`inboxTestFirst`, a `confirmDialog`: the sign-in comes from
  FAFO's server, so the provider may send a security alert about a new sign-in, or now and then block it; Test it, Not now),
  kept as `orbit-inbox-test-ok` in localStorage (and in memory), cleared by Erase vault (`clearStore`). One window at a time
  (`inboxTestAsk`), which locking closes. Test it takes a press only 600 ms after the window opens (`confirmDialog`'s
  `hold`), with the cursor on Not now, so a double tap (a phone's sheet puts Test it where Check and use was) or a second
  Enter can't press it unread and mark the caveat as said.
- **Three places Test runs:** IMAP's cards (`data-act="test-inbox"`, `testInboxHere`, in place: "Testing…" and a spinner
  with "Signing in from FAFO's server…", then a toast), the inbox editor (`#i-test`, on the web too), and the step-by-step
  setup's Check and use (`openInboxGuide`'s `canTest`, with "Check and use signs in from FAFO's server to check it, then
  signs out. FAFO keeps nothing there."). One at a time: a card's test is marked in `INBOX_TESTING` before the caveat
  window (every card's Test is off meanwhile; only a running one says Testing…), and the editor's button and the setup's
  `busy` are set before anything is awaited, so a double click sends one request. Locking clears the marks, and a test the
  vault locked during, or whose window closed, shows and notes nothing.
- **The words** (`webTestText`): `mailError`'s for the server's own answer only when it reads it as a password problem
  (its network and certificate words are about this computer, not FAFO's server's sign-in), and words naming FAFO's server
  for the rest (blocked: sign in to it in your browser; temporary; can't connect securely to a custom server; the limits;
  a kind of answer a newer worker gives). The server's words are always escaped or `textContent`, never a link.
- **Where results go:** `S._local.ibx` (`ibxNote`: `{f, ok, at, n, why, text}` per inbox id, for inboxes that still exist;
  per device, never synced, and never on the inboxes). A result counts only for the credentials tested (`ibxFp`, a hash of
  the address, server, port and app password; `ibxResult`), so a changed password reads Not checked here yet again.
  Refused, offline and slow tests aren't kept. Turning sync on, or the online copy replaced or deleted, rebuilds `_local`
  and forgets them (a cache: not carried through). They feed IMAP's card (Connected · checked …, Error with the words, or
  "Couldn't check from FAFO's server" with them, not red) and Inbox error on Store logins' and IMAP's counts, pills and
  marks (`inboxCheck`, whose titles then say "FAFO's server couldn't sign in (Test on IMAP): …"), but only a result that
  says the inbox is wrong (`ibxBad(r, inbox)`: auth, account, method, or connect or not-imap for a custom server);
  blocked, temporary, timed-out and unreachable checks of the six providers (a connection closed before its greeting
  too: their names are FAFO's own, so "check the server name" can't apply) change no count. An inbox not tested still
  counts as connected on the web, as before. The card's words wrap anywhere, as a long address has no break point.
- **A new inbox's result is kept on Save**: from Add inbox's Test or its setup (`wireImap`'s `filled`, `r.res`), and from
  the store login editor's setup when Save login makes or links that inbox.
- **With no key** (a vault made with Use this browser only, never synced), IMAP's Test is off with "Test needs your license
  key in this browser: Settings, then Web version & sync, then Turn on sync. Or test it in the desktop app.", its web note
  adds how to add the key, the cards say Status shows in the desktop app, and the editor and the setup have no Test, as
  1.9.148 had. On claude.ai and from a file, as 1.9.148.
- **The web note** with a key: "You're on the web version. Test checks an inbox by signing in to it from FAFO's server, then
  signing out. Reading your email to pull in your orders happens only in the desktop app … Your inbox passwords are kept in
  your encrypted vault, and leave it only when you press Test (FAFO's server signs in with it and keeps nothing) and with
  the slots you submit on that inbox's accounts." (the seller's own FAFO without the slots), and the Inboxes line adds
  "Test signs in from FAFO's server; the status is this browser's last test."
- **The desktop app is unchanged**: every `DESK` branch is as it was, `inboxTestOn()` is false there, and there's no new
  download. Settings → Email import's web text, Store logins' inbox cards and the store login editor's words stay as they
  were. The release note doesn't mention it: only desktop users read notes.
- **Tests:** `web-inbox-test.test.mjs` runs the page in Chromium (in CI after the license key's) against a pretend license
  worker that answers by the inbox's address: no key, the caveat (Not now sends nothing; a double tap on a phone or Enter
  twice can't press it), the exact body, every kind of answer's words and where they show (the server's words escaped on
  the card, both kinds of status line, the pill's title, the editor's note and Test, and the setup), which count as Inbox
  error (not-imap only for a custom server), a long address wrapping on a phone, one at a time from all three places (double
  clicks, the caveat open), locking and deleting mid-test, results across a lock and a reload and out of what sync sends,
  changed credentials, a new inbox's result kept on Save from Add inbox and a new store login, the seller's own FAFO, and
  the desktop's code as 1.9.148 had it (`imapInboxStatus` line by line, and the desktop arms of `inboxCheck`, the card's
  Test, the pill's and mark's titles, the editor's and the setup's words). It waits for a window's first focus before
  typing in it, as a late one moves the cursor mid-fill. `imap-submit.test.mjs`'s two assertions on the web note follow
  the new words.
- Nothing gains a field.

From 1.9.150 **Export profiles picks its formats from a list**, as profile converters do (the owner, 2026-11-15, with the
export files of several bots and a screenshot of a converter's "Export Profiles Using Format" window: "These are all bots
export's format. Create something similar when I want to export a profile in Fafo. Give me an option to choose what I want
to export as. Something like in the picture", then, with Stellar's and Valor's exports: "include these 2 formats too.").
- **The formats** (`EXPORT_FORMATS`, each `{id, name, hint, poss, bot, groups, file(date), make(flat)}`), in the converter's
  order, the bots alphabetically, then AYCD's two, then FAFO's own: HayhaAIO 2.0 (`toHayha`, `profiles-<date>-hayha.Hayha`),
  Hidden AIO (`toHidden`), Refract (`toRefract`), Shikari (`toShikari`, `-shikari.csv`), StellarAIO (`toStellar`), Valor
  (`toValor`), AYCD (`toAycd`), CSV/Google Sheet/Form (`toGoogleSheet`, `-googlesheet.csv`), FAFO CSV (`toCSV`) and FAFO
  backup (JSON). File names from before stay, and the formats there before write the same bytes as 1.9.149's.
- **What the owner's files showed** (one profile each, the same person; they hold a real person's details, so they're not in
  this repo: a check outside it built a profile with each file's values in the page and compared FAFO's export with the file
  byte for byte, random ids and times swapped in, and all seven match). All are UTF-8 with no BOM.
  - HayhaAIO 2.0 (a `.Hayha` file): a JSON list, 2-space indent and no newline at the end, of `{name, shipping, cardInfo,
    oneCheckout, sameAsBilling, billing, groupId, id}`, each address `{firstName, lastName, email, phone, address, address2,
    country, state:{shortCode, name}, city, zipCode}`: the country written out, the state as `{shortCode:"TX",
    name:"Texas"}`, the phone's digits, the profile's email on both, `cardInfo {cardNumber, holder, expMonth, expYear,
    cvv}` with `expMonth` "07" and `expYear` 2031 a number (null with no year), billing written out even when it's the
    shipping address, `groupId` and `id` v4 UUIDs. `groupId` is our choice (the file has one profile): one new id per FAFO
    group in that export, profiles with no group sharing one, so a group stays together in Hayha.
  - Refract: `{name, email, oneTimeUse, shipping, billing, payment:{name, num, year, month, cvv}, id, createdAt,
    updatedAt}`, the province and country written out, the phone's digits on the address, `oneTimeUse` for Only one
    checkout, `year` "2031" and `month` "07" as strings, no card type, `id` "prf-" and a v4 UUID, `createdAt` a second
    before `updatedAt` (now). Billing to the shipping address is exactly the file's `{sameAsShipping:true, firstName:"",
    lastName:"", address1:"", address2:"", city:"", postalCode:"", phone:""}` (`REFRACT_SAME`, no province or country); a
    billing address of its own has no sample: a guess, `sameAsShipping:false` and the address written out as shipping is,
    with the profile's phone.
  - Shikari: the license worker's Shikari CSV exactly (`shikariCsv`, `SHIKARI_COLS`, `csvCell`, 2026-10-09), ported to the
    page (`toShikari`, `SLOT_COLS`, `SHIKARI_COUNTRY`) from the values a slots CSV row has (`slotRow`), but the profile's
    own email: keep the two the same. The test runs the worker's own `shikariCsv` on a slots CSV of the same profiles.
  - CSV/Google Sheet/Form: AYCD's Google Sheet template, its 29 columns (`GSHEET_COLS`, "Email Address" to "Size
    (Optional)"), a row per profile with Hidden's values (`toHidden`: true and false, AmericanExpress and a RedCard as Visa,
    the card number's digits, 07 and 2031, the phone's digits, the state and country written out), billing written out even
    when it's the shipping address, Address 3 empty, the size last; quoted only for `" , CR LF`, CRLF after every line.
  - Hidden AIO, StellarAIO and Valor: 1.9.132's and 1.9.131's exports match as they are. They confirm the Amex card types
    (Valor's amex, Stellar's Amex, Hidden's AmericanExpress) and Valor's Amex number in 4-6-5.
  - The new formats, as Stellar and Hidden: the card's own name, else the billing name (Shikari has no name on card), and
    the phone as `plainPhone`; Valor's phone is `valorPhone`'s (512-555-0100) and Shikari's the worker's. AYCD, FAFO CSV and
    FAFO backup keep the card's name and the phone as saved, as before.
- **The window** (`openExport`, from Profiles' selection bar and the right-click menu of selected profiles; Profiles has no
  Export button of its own), in FAFO's look, laid out as the converter's:
  - Which profiles, and Skip profiles missing an address or card, as before.
  - **Export formats**: "Pick one or more. Each one downloads as its own file.", a Search box (`#ex-find`, labelled Search
    formats for screen readers; every word typed in a format's name or hint, case and accents ignored, `exportFold`; "No
    format matches."; a row it hides keeps its tick; while something is typed the list keeps the height it had, so the
    window, centred on a desktop, doesn't shrink and move the box from under the cursor), then the list (`#ex-fmts`,
    about 7 rows high with its own scroll, `.ex-row` with `input[name="fmt"]`, the name and its hint). Wider than a phone,
    the list gives up height, down to about 3 rows, before the note under it leaves the window's view (`.ex-win`,
    `.ex-sec`), so a laptop's window (1366 × 768, 1440 × 900, the desktop app's 1280 × 860) shows the note on opening.
  - The note (`#ex-note`): "N profiles ready (M skipped). The files include full card numbers and CVVs in plain text, so
    delete them once you're done." ("The file…it" with one format), then for the formats picked (`exportNotes`): one
    sentence on what the bots' formats leave out, naming them (`poss`: "Store logins aren't part of HayhaAIO 2.0's,
    Refract's and AYCD's profile formats, and groups aren't part of Refract's, so they're left out."; Hayha and AYCD keep
    groups), Valor's import, Stellar's card types and RedCard PIN (as before), and "In Excel, import card columns as text so
    numbers aren't rounded." for FAFO CSV and the Google Sheet. None picked: "Pick a format to export.", and Download and
    Copy are off.
  - Copy only with one format picked (else off, titled "Copy works with one format at a time"); Download, or "Download N
    files" (hidden where downloads aren't available, as before).
- **Several files** save one after another in the list's order, each through `saveFile` (its new `quiet`: no toast), 700 ms
  apart where the browser or the desktop app takes them (`blobSave`), so a browser's "download multiple files" prompt comes
  once. The desktop app's save window takes the focus from FAFO's and the page can't await it, so there the next file also
  waits for the focus to come back (2 minutes at most; not tried in Electron). One that fails or is declined (claude.ai's)
  stops the rest and the window stays, saying which went (`#ex-out`, "Downloaded HayhaAIO 2.0 and Hidden AIO. Refract and
  Shikari weren't downloaded.", scrolled into view); all of them close it with one toast ("Downloaded 3 files"). `blobSave`
  gives a name it doesn't know (`.Hayha`) the type application/octet-stream, so no browser adds an extension (`.txt` is
  still text/plain).
- **A double click** on Download or Copy: a closing window is inert while it fades, so the second click would press what's
  under it (on a laptop, the selection bar's Delete, which asked "Delete N profiles?"). Closed by a click, the window drops
  a click with `detail` 2 or more for 400 ms (`onClose`, as the inbox guide's `eatClick`); a click on its own still goes
  through.
- **The picks** start as this device's last export's (`orbit-export-fmts` in localStorage, read and written in try/catch,
  also in memory, `exportPicks`, `exportPicksSave`; unknown ids dropped; never synced; Erase vault's `clearStore` clears
  it), else FAFO backup (JSON) alone, as before; saved when a file is copied or downloaded.
- **Tests:** `export-formats.test.mjs` runs the page in Chromium (in CI after the web inbox test's), as the web version, on
  a vault of made-up profiles (an Amex billing to its shipping address, a Visa with a billing address of its own and no name
  on the card, a Canadian one, a RedCard with no PIN, a JCB whose names and city start with `+ - = @` and whose street has a
  comma and quotes, two groups and none, one skipped): the list's order, names and hints, the search (the box staying put
  as it narrows the list), the notes, Copy, every
  format's exact text from its downloaded file and name against fixtures written in the test (ids and Refract's times
  checked by shape, then swapped), Hayha's numeric `expYear` and one `groupId` per group, Shikari equal to the worker's
  `shikariCsv` (read from `license-worker/src/index.js`, which doesn't load in node), CRLF and no BOM in both CSVs, ten
  files in order with one toast, one failing (at 1280 × 720, its line scrolled into view), the picks across opening again, a
  reload, unknown ids, storage that throws and Erase vault, the note in view on opening at 1366 × 768, 1280 × 860 and
  1440 × 900 (with nothing and four formats picked), a double click on Download (one file, nothing pressed under it, a click
  right after it still goes through), and a 375 × 667 phone where the list scrolls and every row can be ticked. It fails if
  the newest page has no `EXPORT_FORMATS`. CI runs it on pull requests that change `license-worker/src/index.js` too.
- Nothing gains a field.

From 1.9.151 Settings → Backups → **Orders as CSV** (`ordersCSV`) ends with three more columns, **Ship Address**, **Inbox**
and **Unit Price** (the owner's request, 2026-11-16, for a sheet of the Target orders placed on 11/13 like the 10/9 one,
with each product's unit price, which leaves three people's orders out by the address they ship to: every order there ships
to the same name, and the orders' emails went to inboxes the Gmail connector can't read). The columns before them stay where
they were, so nothing that reads the file by position moves. Ship Address is the order's `shipAddr` on one line (`csvAddr`:
its lines trimmed, a comma at a line's end dropped, empty ones left out, joined with ", "), Inbox its `inbox` (the email
address of the inbox it came to), Unit Price its `priceEach` as the email gave it ("$x / ea", read by `parseOrderEmail` and
kept by `planOrderImport` and `repairFromConfirmations`); each is empty for an order with none (the seller's alerts and
orders typed by hand have no unit price). No order has a tax or shipping field. `orders-csv.test.mjs` runs the page in
Chromium (in CI after Export profiles' formats) on a vault made with Use this browser only and made-up orders: the file's
whole text, from the button (`orders-<date>.csv`, no BOM) and from `ordersCSV`, addresses on several lines (blank lines, a
line break at either end, a comma at a line's end, spaces around), quotes in an item, a unit price and none, an order with
no address or inbox, and no orders. It fails if the newest page has no Unit Price column. Nothing gains a field.

From 1.9.152 the orders page is called **Dashboard** (the owner's request, 2026-11-16, with a screenshot of the sidebar's
Orders: "Change orders to Dashboard"): the sidebar's first item, the phone's first tab (`#mnav`), the page's heading
(`view-title`) and the help that sends someone there (the Picture window's "select the order on the Dashboard", Send to
buyer's "on their Dashboard", Settings' Alerts and Orders your seller places, the setup guide's step 6). Its id stays
`orders` (`data-id`, `UI.view`, `ORDERS_SHOWN`, `order-…` actions), so saved views, notifications and every test that clicks
`#side [data-id="orders"]` are as before, and so are the words about orders themselves (Orders as CSV, Orders sent to
buyers, Settings' Orders eyebrow over Alerts, the phone tracker's Orders app). The front page says it too
(`web-worker/src/site.js`, which Deploy web app ships on merge): its phone mockup's heading and "Paste your order
confirmation emails into the Dashboard". `dashboard.test.mjs` runs the page in Chromium (in CI after Orders as CSV): the
sidebar and the heading on a desktop, the first tab on a phone, and no help text naming the Orders page; it fails if the
newest page has no Dashboard heading. `walkthrough.test.mjs` follows step 6's new words. Nothing gains a field.

From 1.9.153 the Dashboard's selection bar has **Export** (the owner's request, 2026-11-16, with their orders report for a
day's Target orders: "Include an export button at the bottom. Format should be like that file."), between Send to buyer and
Delete (`orders-export`, `openOrdersExport`). It saves the orders picked as an Excel workbook laid out as that report, made
in the page (between `ORDERS-XLSX-START` and `ORDERS-XLSX-END`; no library: `zipStore` writes a zip with its files stored,
`xlBook` the parts, with inline text, formulas carrying their values and `fullCalcOnLoad`):
- **Summary:** the title (A1:D1; a long one wraps), "Cost = order total including tax. Click a person name for their tab.",
  then each person's addresses (the name a link to their tab, the order count, the total a formula to the tab's address
  total), a subtotal per person, GRAND TOTAL (the subtotals added up, or past Excel's 8,192 characters a formula a SUMIF of
  them), "Check vs All Orders tab (should be 0)" and notes (the card's bank, cancelled orders, inboxes, how tax was worked
  out, orders under their items or with no total, discounts). Four rows frozen.
- **A tab per person**, the most orders first: a section per address (the address on navy, "N order(s) placed …" with the
  spellings grouped there in the rows' order, "Last card used (last order listed): …", then Order #, Order Date,
  Description, Cost, Card Used / Bank, Delivery Status, and the address total), and with more than one address "TOTAL -
  <person>". Landscape, one page wide.
- **All Orders** (a row per order: person, grouped address, order number, date, ship-to name, address as entered,
  description, qty, unit price, shipping, tax, total, card, status, inbox; the total; the filter; a row frozen) and
  **Cancelled (excluded)** (canceled orders, or "(none)").
- Fonts, fills, borders, number formats, column widths (Tax as wide as Shipping, the report's J:K), print setup and row
  heights are the report's (`OX`); a row whose wrapped text takes more lines is taller (`xlLines`), as merged cells don't
  grow by themselves.
- **Tax** (`oxFits`, `oxSplit`): FAFO keeps an order's total and unit price (`priceEach`), not its tax, so total = (qty x
  unit price - a discount) + tax, the tax that amount times a sales tax rate rounded to the cent (or, with no discount, a
  unit's tax rounded, times qty). Rates are 0, or 2.9 % to 11.5 % in 0.05 % or 1/8 % steps (6.35 %, 8.875 %, 9.375 %, 10.25
  %), discounts $5 to $30 in $5 steps (on 11/13 some Target orders were $5 less before tax). No discount when a rate fits,
  and a discount only at a rate some order in the export shows with none, its ZIP's first (`ratesFor`), so one is never
  guessed from one order alone. Shipping is 0 then. When nothing fits, the tax column is the total less the items ("tax and
  any shipping"); empty with no unit price (a seller's alert, typed in) or a total under the items.
- **Who each address is for** is the owner's to say: the window lists the addresses of the orders not canceled (`oxGroups`,
  `oxKey`: Send to buyer's `shareAddrKey` of the address on one line, so Jig's spellings of one building are one; else the
  address as written; no address, the ship-to name; split by the buyer orders were sent to, so two buyers at one building
  are two), each labelled as the report writes an address (`oxCanon`: no dots or unit line, North as N but not when it's the
  street's name, as shareAddrKey decides; no country), with a name: one given before (the synced setting `exportPeople`,
  {"<group key>": {name, at}}, merged per entry by `syncMerge`, 3000 at most), else the buyer the orders were sent to
  (`shareTo`, without "@user" or "License …"), a remembered address's buyer (`shareTargetOf`), the ship-to name. Names
  changed there are kept on Download; one set back to FAFO's (or left empty) is dropped. Names are people in any case. Tab
  names lose what XML can't hold and `[]:*?/\`, keep 31 characters (never half an emoji), have no apostrophe or space at
  either end, and never repeat or take the report's own (`Summary 2`, `Pat 2`). Text like SpreadsheetML's own escape
  (`_x0041_`) is escaped (`xlText`).
- The title, the file name and the stores go by the orders not canceled. The file is `<Store>_Orders_<MM-DD-YYYY>.xlsx`
  (`Target_Orders_11-13-2026.xlsx`), `<Store>_Orders_<first>_to_<last>.xlsx` over several days, and `FAFO_Orders_…` for
  several stores, whose descriptions then start with the store.
- **The window:** a click on the backdrop leaves it open (the names typed stay), a double click on Download Excel saves once
  and presses nothing under it (as Export profiles, 1.9.150), a save the vault locks during writes no names, and a copy of
  FAFO that can't save files says to open app.fafoaco.com.
- **Tests:** `orders-export.test.mjs` runs the page in Chromium (in CI after Dashboard's) on made-up orders, kept in the
  vault out of order: the bar, the window's addresses and names, the backdrop, a double click, the download unzipped (each
  CRC) and every part read with DOMParser (well-formed), how the parts are wired (relationships, content types, each
  worksheet's elements in the schema's order, frozen panes), each sheet's values, formulas and their values, styles, merges,
  links, filter, widths, heights and print setup, a name remembered across a lock and forgotten, a title typed, `oxSplit`
  (real rates, discounts only with another order's rate, Connecticut's 6.35 %), `oxCanon`, two stores and days, a canceled
  order elsewhere, a $10 discount, a total under its items, a preorder, a section over two days, no total, groups (two
  buyers at one building, no address, unreadable addresses), tab names (an apostrophe at the cut, half an emoji, a control
  character), characters XML can't hold, the SUMIF past 8,192 characters, every order canceled. `sync-merge.test.mjs` merges
  `exportPeople` (guarded by `ORDERS-XLSX-START`, not by the entry it tests). Checked outside the repo against the owner's
  real orders: LibreOffice opens it with no formula errors and the same values the page cached. Settings gain
  `exportPeople`, which 1.9.112 syncs as it is.

From 1.9.154 Invoice shows **checkout prices by the order's amount before tax** (the owner's request, 2026-11-16; the
worker section above), and FAFO sends what each checkout is priced on:
- **What's sent:** orders gain `subtotal`, the email's Subtotal, Sub-total or Sub Total (Target's "Subtotal (2 items)").
  `repairFromConfirmations` fills it on orders from before without counting it as a repair.
  - `orderSubBeforeTax(o)` is the amount before tax: the subtotal, else qty × `priceEach`, as the email gives them. It's
    "" when the total is below it (a discount or credit: the worker then goes by the total, which never overcharges) or,
    with no subtotal, above it by more than tax and $10 could explain (a second item). A store discount the total doesn't
    show below the items' price isn't taken off: one order alone can't tell a discount from another tax rate (the review
    found false ones from `oxFits` at rates it doesn't list and with tax rounded per unit).
  - POST /alerts events add `sub`, and `billEvent` adds `sub` and `total`. Send to buyer's events are unchanged.
  - The total's fallback reads neither "Sub-total" nor "Sub Total" as the total (`(?<!sub[\s-]?)\btotal`), and still
    reads "ORDER-TOTAL:".
- **Invoice**, only when the worker sends `prices.tiers` (with none, 1.9.153's wording, except that Submit's block window
  names no price when no answer is in memory):
  - the plan card's "$5–$25 per checkout" with the tiers listed and "Amount not known" (`prices.unknown`, `billUnknown`;
    the range takes it in when it's outside the tiers');
  - the heading "Pay per checkout · $5 to $25 by order amount", and the footer's tiers with ", or $10 when FAFO can't tell
    an order's amount";
  - "Ones already on your invoice keep the price they had." only while an owed line isn't at what it would cost now
    (`billKeptLine`);
  - each row's amount with its note (`billBasisNote`, `.inv-basis`; none for Friends and Family);
  - Cancel plan, Switch, Submit's block window, the setup guide's step 4 and the owner's Settings → Billing name the
    tiers. Friends and Family see $5 as before.
- **Tests:** `billing.test.mjs` (the alert and report fields, the parse, discounts, the repair, every Invoice wording with
  and without tiers, the unknown price, kept lines, Friends and Family) and `walkthrough.test.mjs` (step 4 with tiers).
- Orders gain `subtotal`, which 1.9.112 syncs as it is.

From 1.9.155 Interests has the revamp's look and **Send to seller** (the owner's request, 2026-11-17; the worker section
above): buyers send their picks to the seller's channel without submitting slots again.
- **The view** (`renderInterests`): a counts strip (Products, Picked, Sets, Last sent), a store filter when the list has two
  stores (`UI.store`, `interestStoreShown`), sections per set with "N of M picked" and Tick all (on what's shown), and cards
  in a grid (`interestCardHTML`: picture, store mark, name, "Set · SKU", the description clamped to 3 lines, and Run this, the
  same checkbox, as a pill; picked ones get an `--info` edge). On a phone the cards are rows.
- **The bar** (`interestBarHTML`, sticky at the bottom, above which `pageRoom` lifts the setup guide): what's picked by store,
  whether the seller has it (`interestSendState`: not sent, sent N ago, changed since sent, nothing picked), and Send N picks,
  Send update or Sent. `interestsSend` posts every store's picks (`interestsForStores`) with `S.submitName`, one at a time,
  and writes the synced setting `interestSent`: one string, JSON of `{at, sig, kept}` (`interestSentWrite`; read leniently
  by `interestSentLocal`), so sync merges it whole, never one send's time with another's picks. `sig` is
  `interestPicksSig`, a SHA-256 in the page (`interestSha256`) matching the worker's; the newer of it and the worker's
  `sent` decides (`interestLastSent`), and with the picks kept, a product the owner takes off the list doesn't count as a
  change (`interestSameAs`). A send whose sig differs from the page's (its list is behind the worker's) fetches the whole
  list at once (`interestsCatchUp`). A Submit whose batch carried every store's picks counts as a send too
  (`interestsSentWithBatch`). Each refusal has its words, and the ticks are always kept. The owner's FAFO has no bar.
- Submit's interest line and the setup guide's step 3 mention Send to seller.
- **Tests:** `interests.test.mjs` (the view, the bar's states, the request, every answer, a lock mid-send, the phone, the
  guide above the bar, the owner) and the worker's e2e. Settings gain `interestSent`, which 1.9.112 syncs as it is.
- **Card numbers need their length** (the owner's request, 2026-11-17, with a screenshot of a RedCard with 17 digits: "CC only
  contains 16 digits, do not let buyer save profile until it is entered correctly"): `validateCard` (the profile editor's
  and the card editor's Save, and the profile's problem icon) wants 16 digits for a Target RedCard, Visa, Mastercard and
  Discover and 15 for American Express (`cardLen`), and says how many it has ("A RedCard number has 16 digits. This one has
  17."). Until then only the checksum was checked (a 17-digit number passes it one time in ten) and a RedCard none. Import
  cards skips a number of the wrong length as it does one that fails the checksum. `card-number.test.mjs` runs the page's
  own `validateCard` in node (in CI after the Dashboard export's).

From 1.9.156 Interests' **Send to seller** is **Send to runner** (the owner's request, 2026-11-17: "Can you change "Send to
Seller" to "Send to Runner""), and the rest of Interests a buyer reads calls the seller their runner, as the front page does
(2026-10-13): the bar ("Your runner has these picks, sent …", "Tick Run this on the products you'd like your runner to
run.", its title and label), what a send says ("Sent your picks to your runner", "Your runner already has these picks",
"Your runner's Discord didn't take them just now…"), the line under the heading (the owner's too: "…when they press Send to
runner…"), and the list's loading and empty states ("Loading your runner's list…", "Your runner hasn't listed any products
yet."). Submit's line and the setup guide's step 3 name the button "Send to runner", and say seller otherwise, as the rest
of the app does. The worker's Discord message ("🎯 **<buyer>** sent their Interests…") names no seller and is unchanged.
`interests.test.mjs` (`RUNNER`, `who`) and `walkthrough.test.mjs` read either wording, and the newest page must say runner.
Nothing gains a field.

From 1.9.157 the **IMAP tab is gone** and every inbox and store login has a **light** (the owner, 2026-11-17, with a
screenshot of the IMAP tab: "i find this IMAP tab is unnecessary because the same thing is repeated in Store Login. If we
remove IMAP tab, will it lose its functionality?"; told what only IMAP had, they agreed to move it to Store logins, then "can
you make a feature to where if an Imap is good then a good light is lit up and fafo cannot connect to its inbox then shows a
red light?" and "yes share between devices, only check on Test"; they approved a mockup, with Test on its own row).
- **The light** is one function's (`inboxLight`): green **Inbox OK**, the inbox's last check signed in; red **Can't sign
  in**, its last check couldn't because of the inbox (the email or app password refused, the account or server turning it
  down, a custom server's name, certificate or connection: `deskTells` and `deskErrBad` for the desktop's errors, read as
  `mailError` does, and 1.9.149's `ibxBad` for FAFO's server's); gray **Not checked yet**, no check for its current email,
  server, port and app password (`ibxFp`, so a changed password is gray again). A store login with no inbox saved is gray
  **Needs an inbox** with **Set up inbox** (its editor, `edit-login`, `loginSetupHTML`). A check that couldn't tell (this
  computer offline, `navigator.onLine`, its network, antivirus or clock, a sync that stopped; FAFO's server blocked,
  throttled or unreachable at one of the six providers) leaves the light as it was and is said in words: the hover text
  (`lightTitle`) and "Couldn't check from this computer · 5 min ago" or "…from FAFO's server" on the inbox's card (the
  desktop's: its last email sync's `syncError`, or its last Test's or setup check's, `deskTry` `{at, f, err}`, per device,
  the newer). The desktop words a mail server name that doesn't exist and this computer's DNS or internet being down
  (ENOTFOUND, EAI_AGAIN) the same, "Couldn't find that mail server", so that's red only for a custom server and only while
  another inbox signed in from this computer in the last 15 minutes (`deskLookupsWork`; the review: a hotel's Wi-Fi with no
  internet turned a custom server red on every device). Known gap: the desktop app (`friendlyError` in
  `desktop/imap-sync.js`) words every NO to its sign-in "Sign-in failed…", so a provider's temporary refusal there (Gmail's
  "Too many simultaneous connections", "[UNAVAILABLE]") reads as the password's and is red until the next check that signs
  in; telling them apart (its `serverResponseCode` before `authenticationFailed`) needs a new download, the owner's call. The dot is aria-hidden and always beside
  its words (`lightHTML`; `LIGHT_WORD`, `LIGHT_SHORT` for Compact and the List), whose colours keep 4.5:1 in all five themes
  (`.lt-w-ok`, `.lt-w-bad` darker in the light themes and the default's red lighter, as the pills', 1.9.124; measured on the
  cards and ticked List rows, lowest 5.3:1).
- **Shared between devices:** a new synced field on each inbox, `chk` `{ok, at, why, by:"desktop"|"server", f}` (`why` the
  reason's words, at most 200 characters, `chkClip`, never a password; `f` the `ibxFp` of the credentials checked). It isn't
  in `SYNC_DEVICE_FIELDS`, so it syncs, and 1.9.112 and up sync it as it is (a new field on an existing item). The light is
  the newest of `chk`, this desktop's own last check (`deskChk` `{ok, at, f, err, u}`, per device, with `syncErrAt`, when its
  last email sync failed, and `deskTry`: all added to `SYNC_DEVICE_FIELDS`) and this browser's own Test (`S._local.ibx`,
  `ibxResult`), each only while its `f` matches. What a desktop before 1.9.157 kept (`lastSync`, `syncError`) becomes this
  computer's `deskChk` once, at unlock (`deskChkSeed`, in `startApp`), with the `ibxFp` of the inbox as it is then, so an edit
  afterwards (a custom server's port in the inbox editor, which starts no sync) is gray: green at `lastSync`; red when its
  last sync was refused because of the inbox, at a time not known (`u`: "Couldn't sign in on its last sync", no "checked …
  ago", `lightBadHead`; the review saw "checked 20774 days ago"); nothing for one with neither, or whose failed sync 1.9.157
  timed (`syncErrAt`: offline, say), which stays gray until a check tells. Writes go
  through `inboxLightNote(id, cred, res, by, sync, when)`, only for an answer that told: the desktop after each sign-in (email
  sync, Test on a card, the inbox editor's Test, the step-by-step setup's check, which from 1.9.157 passes its result on the
  desktop too, and with Use it anyway the last one that failed) and the web after a Test (its card's, the editor's, the
  setup's). An email sync writes `chk` only when the light changes (or why it's red) or `chk` is over 6 hours old
  (`CHK_STALE_MS`), so a sync every 15 minutes doesn't change the vault; Test always writes. The web never signs in on its
  own: only Test (1.9.149). `syncMerge`, for an inbox changed on both sides, keeps the `chk` made for the email, server, port
  and app password it ends up with, whichever side's other fields win, field by field or whole: by `f` against its new
  `fpOf` argument (the page passes `ibxFp`; without it, a side whose own credentials are the merged ones), the newer when both
  or neither are (the review: the web's green Test of a new password lost to the desktop's later refusal of the old one, and
  every device showed gray). And an inbox deleted on one side while the other only rewrote its `chk` stays deleted (the
  review: a laptop waking after a night rewrites every inbox's 6-hour-old `chk` before its merge, which brought back an inbox
  deleted on the web, with its app password): the merge compares the survivor without `chk` with the version both started
  from (`orig`; `syncNote` keeps it for an inbox deleted on this device too, `goneIbx`), so an edit still beats a deletion. A
  page before 1.9.157 that does the merge still brings it back.
- **Store logins** has IMAP's things: the light on every layout's login (the Comfortable card's inbox line, Compact and the
  List short), each inbox card with the light before its email, its status ("Signed in · checked 4 min ago", "Couldn't sign
  in · checked 1 hr ago" with why under it, "Not checked yet: press Test"; `inboxStatusHTML`) and **Test** on a row of its own
  under it (`inboxCardHTML`, `inboxTestBtnHTML`). Test runs in place on both (`testInboxHere`): the web's as 1.9.149's
  (`inboxTestOn`, the caveat, one at a time, its words, off with no license key and 1.9.149's explanation), the desktop's
  with its own `testInbox` (`deskTestOn`; off while that inbox syncs; a desktop app without it opens the editor). The counts
  strip says Logins, Inbox OK, Can't sign in, Not checked yet and Need an inbox (when any; they add up to Logins), Inboxes;
  **Need an inbox** and **Can't sign in** are buttons (`aria-pressed`, `login-filter`, `UI.loginFilter`, `loginFilterOk` in
  `visibleLogins`, so Select all and the group chips and search still apply) that show only those logins (Need an inbox no
  inboxes; Can't sign in only those that can't), with Show all logins; a view change puts all back. IMAP's warning is under
  the counts: "N store logins still need an inbox. Without one, your bot can't read the sign-in code to log into the account,
  so M profiles may not get pulled." with Show them (the "so M profiles" clause only when M > 0, by profiles linked to those
  logins: the owner's screenshot said "so 0 profiles"), and one for inboxes that can't sign in (which, up to 3, and to check
  the email and app password, then press Test). IMAP's web note (email sync only in the desktop app, orders pasted on the
  web, Test from FAFO's server keeps nothing, where inbox passwords go) is under the Inboxes heading, whose line says what
  the lights mean. Logins' dot in the counts is blue, not the accent, which is red in two themes.
- **IMAP's tab is gone:** the sidebar item, the phone's tab, `renderImap`, `imapInboxStatus`, `inboxCheck` and the old pills
  and marks (`loginInboxPill`, `loginInboxMark`, `loginInboxCounts`, `inboxKpis`), and every `UI.view === "imap"` (`inboxViews`,
  the email sync's redraws, `refreshSlotAllow`'s, `premiumApply`'s); a view or a stale click on IMAP opens Store logins
  (`render`, `renderMain`, the `view` action). Store logins' sidebar item keeps its total with a small red light while an
  inbox can't sign in or a login needs one (`loginsNavLight`, `loginsAttention`; its title and a screen reader's words say
  which), as the phone's Logins tab does. IMAP's slot summary isn't moved: Submit has it.
- **Tests:** `inbox-lights.test.mjs` (CI, after the card number lengths) runs the page in Chromium as the web version against
  a pretend license worker and as the desktop app (`window.pvDesktop` stubbed, its email sync's and Test's answers picked):
  the IMAP tab gone (sidebar, phone, a saved and a stale view), every light on the login cards in all three layouts and on
  the inbox cards, another device's `chk` read, the counts, both filters with the group chips, the search and Select all, and
  the keyboard's cursor staying on the pressed button or the warning's link (`aria-pressed`; the filter draws the page again,
  so `login-filter` puts it back), the warnings (and no "0 profiles"), the sidebar's light, Test on a card writing `chk`
  (what sync sends) on both, blocked and unreachable at Gmail from FAFO's server never red (a custom server it can't reach
  securely is), offline and a network error never red, a custom server's name red only with another inbox signed in from
  this computer in the last 15 minutes and its certificate red, but not Gmail's, the desktop's Test that couldn't tell said on
  its card and hover (`deskTry`, not in what sync sends), the 6-hour throttle, a changed password gray, the newer of two
  devices' checks, what a desktop before 1.9.157 kept seeded at unlock (red with no time, green at `lastSync`, gray after an
  edit, a new inbox refused offline gray), the step-by-step setup's Check and use and Use it anyway saved on the light on
  both (signed in, refused, a network error; from Add inbox and a new store login), an inbox deleted on this device keeping
  its starting version through `syncNote` so a merge with a rewritten `chk` leaves it deleted, the words' contrast in all
  five themes, a phone (the cards' Test whole, inside its card, under the status), and that 1.9.112's device fields don't
  include `chk`. `sync-merge.test.mjs` merges `chk` with two fingerprints (both ways round, field by field and whole) and an
  inbox deleted on one side with only `chk` rewritten on the other (both ways round; an edit still comes back). `web-inbox-test.test.mjs`
  checks 1.9.149's things where they are now (`LIGHTS`: Store logins' cards, the new words, a check that told on its inbox and
  in what sync sends), `imap-submit.test.mjs` the passwords' words under Store logins' Inboxes, and `interests.test.mjs`
  Interests after Store logins; each still passes on 1.9.156. Inboxes gain `chk` (synced), `deskChk`, `deskTry` and
  `syncErrAt` (per device).

From 1.9.158 **each store has its own slot limit** and **a Target store login doesn't need an inbox** (the owner,
2026-11-18; the license worker section above has the worker's side of both, and of Costco's Hayha file).
- **Slot limits per store** (the owner, with a screenshot of Request more slots: "Let's change this slot request window. Each
  retailer should have their own slot request. Example: Costco --- 10, Pokemon Center --- 15, Target --- 30", then "the 20
  slots cap should be per store"; their choices: buyers they'd raised keep that number at each store, the buyer's own caps
  go, and assigned accounts are Target's plus Pokémon Center's):
  - **When:** `slotPerStore()`, while the worker's `/slots/limit` answer has `stores` and the buyer isn't on the monthly
    plan. `refreshSlotAllow` keeps `stores` and `base` in `S.settings.slotAllow` (a per-device setting, `LOCAL_SETTINGS`).
    Without them (an older worker, the monthly plan, whose slots are one number) Submit is 1.9.157's: one total and the
    buyer's caps. A store not in `SLOT_STORES` (target, pokemoncenter, costco), a typed one, has `base` (`limitIn`,
    `storeLimit`).
  - **A store's cap is its limit** (`capOf`): the buyer's own caps (`S.caps`, 3 to start) stay in the data for older devices
    and aren't used. Submit's panel line is "Slot limits, per store:" with each store Submit shows, its mark and its limit
    in bold (`storeAllowHTML`), then Request more slots; while a request waits, no Request link and "You've asked for Target
    30 and Pokémon Center 25, and it's waiting for approval." (only the stores it raises; `slotAskedOf`); a total an older
    FAFO asked for is "90 slots in total", and one from before 2026-11-18 adds "(before each store had its own limit)", never
    a bare number. Each store's header says "Limit 20 · 3 profiles" where the "20 slots cap" link was, "Limit reached" or
    "Over its limit" where "Cap reached" was, "Select all fills up to its limit of 20.", and the note above the stores
    says each store has its own slot limit. A cap link drawn before opens the request window (a stale `cap` click).
  - **Checks go by store:** Select all fills a store up to its limit with no total across stores, a store over its limit
    (one the seller lowered, a vault from before) is named and blocks Submit while the others don't (`storesOver`,
    `slotsOver`, `storeLimitDialog`: "Too many slots switched on at Target", how many to switch off), and switching one on
    at a store's limit asks which to swap out, titled "Target is at its limit of 20", with Request more slots in place of
    Raise cap (`chooseSwap`).
  - **Request more slots** (`openStoreSlotRequest`): "Each store has its own slot limit. Put the number you need at each
    store; the seller gets your request and can approve it.", then Store, Your limit and You need (`.sr-grid`): a row for
    Target, Pokémon Center and Costco, always all three in that order, each with its mark, "Now 20" and a box starting there,
    ringed `--info` above its limit; "Leave a store at its number to keep it as it is."; Your name and Note as before. Each
    box takes its limit to 500 (its own error under it), at least one raised ("Raise at least one store's number."). Only
    the stores whose box changed are sent (`{stores, name, note}`), so a limit the seller changed since this page last asked
    (it asks once a minute while Submit shows) is never asked for in a box the buyer didn't touch. Enter in a box or Your
    name sends it once (not in the Note, not an input method's Return or a held key). The worker's 400 and 409 words show
    in the window, with FAFO's for 401, 429, 503 and no connection. A store's name wraps at its space on a narrow phone,
    never cut short.
  - **Toasts:** "You can now use 30 slots at Target and 25 at Pokémon Center" when the seller raises stores, and "Your
    request for more slots was declined". A billing refusal for over-limit keeps the monthly plan's one number (it drops
    `stores` and `base`). The owner's Send accounts window says one person gets their Target and Pokémon Center slot
    limits together.
- **Costco's files:** Submit's panel, Send somewhere else and Submit's window say the channel gets AYCD and Shikari files,
  "AYCD and Hayha for Costco", or "AYCD and Hayha files" for Costco alone, by the stores there (`sellerFilesShort`,
  `sellerFilesLong`, `costcoKey`), and the owner's Settings text on what the channel gets names Costco's Hayha file.
- **Inbox optional for Target** (the owner, with a screenshot of Add store login's inbox, its app password empty and "Enter
  this inbox's app password, or tick Use a saved inbox": "Technically, imap is not needed for Target, can you make a Bypass
  for this. IMAP is still required for Costco."): `inboxOptional(k)` is Target only; `loginNeedsInbox(l)` is a login with no
  saved inbox (none, or one that's gone) anywhere else.
  - **The store login editor:** at Target the Inbox heading has an outline tag, "Optional for Target" (`#l-ibx-opt`), and
    its line says Target doesn't need one, to leave the app password empty to save the login without one, and to add one for
    the FAFO desktop app ("FAFO" on the desktop) to pull its orders, and for the seller to get its inbox access with the
    slots (`loginInboxLine`). Costco's says Costco sends a sign-in code to it, "so every Costco login needs one"; Pokémon
    Center's and other stores' keep 1.9.157's words, "so every <store> login needs one". Both follow the store pills. Save
    at Target with no app password typed and Use a saved inbox not ticked saves the login with no inbox (`inboxId` null)
    and no error, whatever the inbox's fields were filled in with from the account's email; a password typed means an inbox,
    checked as before, and an inbox email typed by hand that's saved already is linked, as before (`emHand`). Editing a
    Target login and unticking Use a saved inbox with no password drops its inbox.
  - **Store logins:** such a login's light is gray "No inbox" (`loginLight`'s `opt`, `LIGHT_WORD`, with its own hover
    text), then "optional for Target" on the Comfortable card (a line that wraps), and Add inbox, which opens its editor as
    Set up inbox does (`loginNoInboxHTML`, `loginSetupHTML`); Compact and the List say "No inbox". It's never counted in
    Need an inbox, the warning, the Need an inbox filter (`loginFilterOk`) or the sidebar's and phone tab's red light
    (`loginsAttention`); the counts strip adds a gray "No inbox, Target N" when there are any, so the counts still add up to
    Logins.
  - **Submit:** `imapSubmitNote` doesn't warn about a Target slot with no inbox or no app password, while a slot waiting for
    its store login is still counted; a Target login's inbox still goes when it has one, but `slotInbox` no longer falls
    back to the inbox saved for its mailbox there (one saved with none means none; the review of 1.9.158). Costco logins
    and Pokémon Center's own email still do.
  - **Words:** the profile editor's note on a Target store login is `GUIDE_IMAP_NOTE_TARGET` ("An inbox is optional for
    Target. If this store login has one, with its app password, FAFO sends your seller its inbox access with your slots.");
    Costco keeps `GUIDE_IMAP_NOTE`. The setup guide's step 1 adds "At Target it's optional: Target doesn't need an inbox to
    check out."
- **Tests:** `slot-stores.test.mjs` and `target-inbox.test.mjs` run the page in Chromium as the web version against a pretend
  license worker (in CI after the inbox lights'; each fails if the newest page lacks `slotPerStore` or `inboxOptional`).
  - `slot-stores`: the answer kept, Submit's line, limits, Select all and note, the swap window, a store over its limit, the
    request window's rows and checks, the exact body (only the stores changed), a limit the seller changed meanwhile, Enter,
    the line while it waits, approved and declined, a request for a total, the worker's answers, a stale cap click, the
    owner's Send accounts, an older worker's answer and the monthly plan's (1.9.157's Submit), and phones at 375, 360 and
    320 px wide. It reads Submit's panel in one evaluation (`readIn`: an answer coming in draws `#main` again, which detached
    the panel between `$eval`'s two steps, so it read as raw text: CI on 1.9.165) and types in the request window only once
    its first focus has landed (`openRequest`: under load, 25 typed at Pokémon Center went into the Target box).
  - `target-inbox`: the editor at Target, Costco and Pokémon Center (the tag and line, Save with no inbox, a password typed,
    a saved inbox typed by hand or ticked by the account's email, dropping an inbox), Store logins in all three layouts
    (Add inbox, the counts, the warning, the filter, the sidebar's and phone's light), Submit's window and files (no
    fallback to a saved mailbox at Target, Costco's still), Costco's AYCD and Hayha words, the profile editor's note and a
    phone.
  - `inbox-lights`, `imap-submit`, `costco` and `walkthrough` follow the new behaviour where the page has `inboxOptional` and
    still pass on 1.9.157, and `export-formats` checks the worker's `hayhaFromCsv` against `toHayha`.
- **Data:** nothing synced gains a field. `S.settings.slotAllow`, per device, gains `stores` and `base`. A Target store login
  may now have `inboxId` null: a 1.9.157 device shows it as Needs an inbox (counted, with the red light), and its login
  editor asks for an inbox on its next save. A FAFO before 1.9.158 gets the smallest store's limit as its one limit, with
  the buyer's own caps, until it updates.

From 1.9.159 **Costco's logins file carries each slot's inbox access** on its line, and Costco sends no inbox access file
(the owner, 2026-11-19, with a screenshot of a Costco batch's `<buyer>-costco-logins.txt` in Discord: "change costco-logins
to email:::password:::imapemail:::apppassword format"; asked, they chose to drop Costco's `-imap.txt`; the worker section
above has the worker's side, which also writes an older page's Costco lines so).
- **`slotsFiles`:** for a store where `loginOnly(key)` is true (Costco, and a store typed as Costco, `other:costco`), the
  logins file is `{store, kind:"logins", fmt:"imap4", text}`: the same rows in the same order as 1.9.158's email:password
  lines, each `slotImap4Line(r)`, CRLF between and none at the end, and that store gets no `kind:"imap"` file. Every other
  store's files are 1.9.158's, with no `fmt`.
- **`slotImap4Line(r)`:** `<login email>:::<login password>:::<inbox email>:::<app password>`, the inbox `slotInbox(r).inbox`
  written as `imapLineOf` writes it (its email without the +tag, `baseMailAddr`; the password `cleanAppPw`'s) and split at
  its first ":" (an email has none). Every slot gets its line, slots sharing an inbox too (`slotImapLines` gave each inbox
  once). The last two are empty (`email:::password::::::`) with no inbox saved with an app password FAFO can send, and (in
  1.9.159 only) from the seller's own FAFO (`imapOwnFafo`). A login password with `:::` in it isn't escaped.
- **What's unchanged:** Submit's window (`imapSubmitNote`: the inbox access still goes with the slots, and the warnings for
  slots with no app password or no store login), Submit's panel, Send somewhere else, `sellerFilesShort`/`sellerFilesLong`,
  the setup guide and the `GUIDE_IMAP_NOTE*` notes, all still true; and the sealed code a recipient set by hand gets, which
  carries each login's inbox as saved (`loginOut`, +tag and all), as before.
- **Words:** only the owner's Settings text on what the channel gets changed: its logins "(none for Pokémon Center; Costco's
  as email:::password:::imap email:::app password)", and the inbox access "(Costco's is on its logins' lines instead)".
- **Tests** (each knows the new behaviour by `fmt:"imap4"` in the page, so it still passes on 1.9.158):
  - `imap-submit.test.mjs`, only where the page has Costco: Costco's C1 to C6 beside Target and Pokémon Center (a login with
    its own inbox and a +tag login linked to the same one, the inbox on both lines; an inbox at another address with a Gmail
    app password saved with spaces, sent without them; an inbox with no app password, empty fields; an inbox saved with a
    +tag, sent without it; a slot waiting for its login, no line; a login password with a colon, as it is), the lines in
    order, no Costco imap file, and Target's and Pokémon Center's files exactly as before; a recipient set by hand, its code
    opened in the test with a real key (each Costco login's inbox as saved, nothing to `/submissions`); and the seller's own
    FAFO (empty inbox fields, no imap file for any store). Its pretend worker refuses an `imap4` logins file that isn't a
    Costco profiles file's, or has a line without four fields.
  - `costco.test.mjs`: the `fmt` and the four-field line, empty with no inbox, then the inbox once the login is linked, and
    no Costco imap file. `target-inbox.test.mjs`: Target's logins still email:password with their imap file, Costco's four
    fields, also with the inbox saved for a +tag login's mailbox (Costco still falls back to it, 1.9.158).
- Nothing gains a field.

From 1.9.160 **the seller's own FAFO sends its Costco slots' inboxes too** (the owner, 2026-11-19, with their own batch's
`<buyer>-costco-logins.txt`, every line `email:::password::::::`: "we're missing imapemail and imappassword in the list", then
"make sure to format it as email:::password:::imapemail:::imappassword"). Their bot signs in to a Costco account with its inbox
whoever's slot it is, and 1.9.159's `slotImap4Line` left the last two fields empty under `imapOwnFafo`, the 1.9.147 rule that
keeps the owner's own app passwords out of their channel (the license worker's D1 showed the batch came from the order
alerts' license).
- **`slotImap4Line(r)`** no longer looks at `imapOwnFafo`: every FAFO's Costco line is `<login email>:::<login password>:::
  <inbox email>:::<app password>`, the last two empty only with no inbox saved with an app password FAFO can send. The
  owner's Target and Pokémon Center slots still send no imap file (`slotImapLines`), and its Submit window still says
  nothing of inbox access (`imapSubmitNote`).
- **The owner's words** say where its inbox passwords go now (`OWN_COSTCO_IMAP(whose)`: "on the logins' lines of the Costco
  slots you submit on <its / that inbox's / an inbox's> accounts, for your bot to sign in"): Store logins' Inboxes line
  ("Its email and app password go …"), the web note under it ("…leave it when you press Test (…) and …", or with no license
  key "…, and leave it …") and the desktop's Settings → Email import lock line ("FAFO sends them to your email provider to
  sign in, and …"). Never "only" there: a sealed code for Send somewhere else carries every store's inbox (`loginOut`), the
  owner's too; and "on its accounts", as a buyer's words say, since only the inboxes of its Costco slots' accounts go (both
  from the review of 1.9.160). A buyer's words are 1.9.159's.
- An older page from the owner's FAFO sends Costco no imap file, so the worker has nothing to fill those lines from: the
  owner reloads the web version or restarts the desktop app into 1.9.160.
- **Tests** (by `OWN_COSTCO_IMAP` in the page, so each still passes on 1.9.159): `imap-submit.test.mjs`, the owner's Costco
  lines with their inboxes (C4's empty, with no app password), no app password in any file but Costco's logins (its profiles
  CSV and AYCD list included: a page that put one in its AYCD `notes` fails it) and no imap file, and the owner's web note
  and Inboxes line; `web-inbox-test.test.mjs` the owner's web note; `inbox-lights.test.mjs` the desktop's Email import lock
  line, a buyer's and the owner's.
- A buyer who presses Settings → Order alerts for buyers' Turn on is taken for the owner (`orderAlertsOn`, set before the
  owner allows it) by `imapOwnFafo` and `guideBuyer`, since 1.9.145 and 1.9.147: its batches then bring no imap files. On
  2026-11-19 D1's `alert_senders` had only the owner's license, so no buyer is, and it's left as it is.
- Nothing gains a field.

From 1.9.161 Send to buyer has **Add to their invoice** (the owner, 2026-11-19, after changing a buyer's account to get them a
checkout and sending the order with Send to buyer, which billed nothing: "Is there a way to invoice him automatically anytime I
use the function 'send to buyer' on the dashboard?"; asked, they chose the box ticked every time and a remembered address's
orders billed if it was ticked when the address was remembered; the worker section above).
- **The window** (`openSendToBuyer`): its intro ends "Tick Add to their invoice to bill them for this checkout" ("these
  checkouts"), where 1.9.138 to 1.9.160 said sending adds nothing to their invoice; under the buyers, `#sb-bill`, ticked every
  time it opens, with `#sb-bill-hint`: "Each order goes on Sam Sample's invoice as one checkout, priced like their others: $5
  for Friends and Family, otherwise by the order's amount before tax. A store cancel takes it off. An order already on their
  invoice isn't added twice." (the buyer by the name they send slots under, else their Discord name, "their" before one is
  picked); and with Also send future orders ticked too, the note adds "Future orders sent there go on <buyer>'s invoice too."
- **Kept:** Send with it ticked writes `bill: true` on each order's `shareTo` and on the remembered address's entry
  (`buyerAddrs`, with `billFrom`, when it started: kept while it stays billed for that buyer alone), whose orders not given to
  anyone yet carry it (`shareTargetOf`; the same day's ones the address gives too: the second review). `shareMark` writes
  `bill` true or false on the `shareTo` it gives a remembered address's order, so an address billed later never bills one
  already given; one a FAFO before 1.9.161 gave (no `bill`) follows the entry's `bill` if it was given from `billFrom` on (the
  review: a 1.9.160 device running meanwhile marks them first). Unticked, neither has it.
- **The marks** are the order's own `shareBill` `{id, billed, cx, onInv, asked}`, never in `shareTold`, which pages 1.9.138 to
  1.9.160 rewrite whole each time they send a step (the second review: a 1.9.160 desktop running beside a 1.9.161 browser
  dropped them): `billed`, the bill was answered for that buyer (`id`), or the order was canceled before it was billed, so
  nothing is ever added; `onInv`, it's on an invoice ("added" or "had"), kept when the order moves to another buyer, until a
  cancel is answered; `cx`, a cancel was answered, for the order whoever it's with; `asked`, the buyers a bill went to whose
  answer wasn't read: noted before each request and saved, the request waiting for the save (`shareAsk`), taken off once that
  buyer's answer is read, or a refusal before it wrote anything (a 4xx, or "other" or "bad": `shareUnask`), but only the
  `asked` that request added (`it.askedNow`): one an earlier request left, whose answer was never read, stays until a real
  answer (null too only settles this request's), as the worker may have written it (the fifth review). So no connection, a
  5xx, a body cut off ("?"), a lock or a closed tab leave it, and it's kept across a move or an unticked send (the third and
  fourth reviews).
- **Sent** (`sharePlan`): an order with `bill` that its buyer wasn't billed for yet sends its step as it is now with `bill:
  true` and `sub` (`orderSubBeforeTax`), also when there's no new step (its step again, for the bill alone); only that step
  asks, and never a `canceled` one, so an order canceled before it was billed is never added. A `canceled` step goes with
  `bill` only while the order is on an invoice (`onInv`) or a bill was `asked` (`shareCxDue`), and once for the order (`cx`): a cancel whose
  write failed goes again, and one done never goes with bill again, so sending it again for a new ship-to, or to another
  buyer with the box ticked, never cancels a line the owner charged again (the reviews). `shareMark` reads each event's answer;
  a worker before 1.9.161 (no `bill` list, with `res`) can't bill, so it isn't asked again. A new buyer starts over for
  `billed`.
- **The toast** adds "It's on their invoice now." ("They're…", or "N of them is/are…") for those the worker added, and "It
  wasn't added to their invoice: on another buyer's, or not billed for them (Settings, then Billing)." for "not"
  (`reportSharedOrders`' `byBuyer[id].billed` and `notBilled`).
- **Stop sending** doesn't take an order off an invoice, and FAFO sends no more of it, so a store cancel can't either: its
  toast adds "It stays on the buyer's invoice: to take it off, Waive it on the Billing page (Settings, then Billing)." for those
  on one or `asked` (`shareCxDue`).
- **Deleting** an order canceled while it's on an invoice, before its cancel went (Delete N canceled, the order editor, the
  selection bar), keeps the cancel on this device (`shareKeepCancels` from `forgetOrders`: `S.shareCancels`, never synced, like
  `billCancels`, 500 at most, 30 days), which the next run that isn't by hand sends with `bill` to the buyer the order goes to
  now (`shareTargetOf`: none after Stop sending, whose line stays as its toast says; one whose first answer never came too), and
  drops once its bill is answered; Undo (`unforgetOrders`) takes it back (the third and fourth reviews).
- **Settings → Orders sent to buyers** says that with Add to their invoice ticked (it starts ticked) each one goes on that
  buyer's invoice as a checkout, and a remembered address billed that way says "· goes on their invoice".
- **Tests:** `send-to-buyer.test.mjs` (`sharePlan` and `shareMark` with `bill`, the marks kept through an older page's
  `shareTold`, an order canceled before it was billed, cancels until answered, once for the order and across a move, `asked`
  noted before the request (a lock mid-request), kept across a move and an unticked send and after no answer, settled by a 4xx
  or "other" only when that request added it, a deleted order's pending cancel (to the buyer it goes to now, none after Stop sending), a remembered address's orders (the same day's too) and an older FAFO's with `billFrom`, the worker's
  answers per event and the run's count; by `needBill` in the page, so it still passes on 1.9.160), and `send-bill.test.mjs`, which runs the page in Chromium
  as the seller's own FAFO against a pretend worker (in CI after Target's optional inbox): the window, the request, what's kept,
  a remembered address's orders with and without it, a worker that couldn't bill, one before 1.9.161, one it won't add, Stop
  sending, a billed order deleted while canceled and Undo, and the toasts.
- Orders gain `shareBill` and `shareTo` gains `bill`, and `buyerAddrs` entries gain `bill` and `billFrom`, which 1.9.112 syncs
  as they are; `S.shareCancels` is this device's only.

From 1.9.162 the store's emails go **only to the buyer an order is for** (the owner, 2026-12-05: "find a way to stop forwarding
emails to other buyers", then "ship when ready"). Production's `forward_claims` showed two routes:
- **One buyer's address became another's.** A key made by hand that the owner sends other people's orders to had its address
  replaced with a buyer's, so that buyer got the store's emails for four orders shipping to four other people (16 emails). The
  window's cause: an address typed in Send to buyer before a buyer was picked was kept for whichever buyer was picked next,
  over that buyer's own, which the field never showed. The address is the buyer's, for every order sent to them, while the
  window read as if it were for the orders picked.
- **A wrong pick forwarded within seconds.** An order sent to the wrong buyer had its confirmation forwarded 4 seconds after
  Send, and was moved to the right buyer 5 minutes later.

What 1.9.162 does (a first version kept a shared address for the buyer with the oldest entry; its review showed an entry's `at`
can't tell whose it is, as pages before 1.9.162 reset it on every change of the buyer's name, and that taking the first buyer
off handed the address to the other):
- **One address, one buyer** (`fwdBoxKey`: `cleanBoxKey`, so case, a +tag and Gmail's dots are one mailbox; `fwdSharers`,
  `fwdAlsoBy`). An address saved for more than one buyer is forwarded for **none** of them until it's taken off all but one:
  whose it is is the owner's to say.
  - `forwardPlan` leaves their orders out, counting them (`taken`), and `fwdRun`'s `still` checks it again before each claim
    and send.
  - Nothing changes in the data: once the owner's desktop runs 1.9.162, neither buyer of the incident's shared address gets
    anything there until the owner presses × on the one it isn't for.
- **Send to buyer** (`openSendToBuyer`):
  - The field is off until a buyer is picked ("Pick a buyer first"). A pick shows that buyer's own address, and what was typed
    goes with a switch (no "typed before any buyer was picked" branch). A list that drops the picked buyer empties it.
  - Another buyer's address is refused under the field (`fwdOther`, `othersAt`): "That address already gets <buyer>'s emails.
    Each buyer needs an address of their own…"; Send focuses the field and saves and sends nothing. The picked buyer's own
    address, shared with others, isn't refused: `#sb-fwd-now` says "<buyer> has this address too, so FAFO forwards neither
    buyer's emails there. Take it off the one it isn't for in Settings → Orders sent to buyers, or type <buyer>'s own address."
  - `#sb-fwd-now` says what a change does, by every order sent to that buyer (`pickOrders`) and who they ship to (`shipsTo`):
    "<buyer>'s emails go to <old> now. Sending changes that for all N orders sent to them, which ship to A, B and 2 others, and
    the emails already forwarded go to the new address too.", "Sending stops forwarding…", or, for a first address, "Every
    order sent to <buyer> is forwarded there, the one sent before too…".
  - Leaving a shared address (a new one, or empty) takes it off the other buyers saved with it too, so it never falls to one of
    them by itself: "<buyer> has <old> too. Sending takes it off them as well, so it gets no one's emails, unless it's theirs:"
    with a tick box (one other buyer only, `#sb-fwd-keep`, `fwdKeep`, unticked to start and with each pick) "It's <buyer>'s:
    their orders' emails go there" (theirs from then: their entry's `at` becomes now, so their orders wait 10 minutes). A
    respelling of the same mailbox stays shared. Send's toast names the buyers it was taken off ("<buyer> had <address> too: it
    was taken off them as well, so their orders' emails aren't forwarded until you give them an address in Send to buyer.").
  - Orders picked for more than one ship-to name: `#sb-note` starts "These N orders ship to N people: A (3), B (1)… Send each
    buyer only the ones that are theirs." (On Nov 20 four orders, two people's, went to one buyer.)
  - The hint says it's the buyer's address, for every order sent to them, starting 10 minutes after Send.
  - Send keeps an entry's `at` when only the buyer's name changes, so it's when the address was set.
- **10 minutes before an order's emails go** (`FWD_NEW_MS`, `fwdHeldUntil`): from `shareTo.at` (sent to that buyer) and from the
  buyer's entry's `at` (their address set), so a wrong buyer picked with an address typed forwards none of that buyer's earlier
  orders either. A time more than 10 minutes ahead (another device's clock) holds nothing. `forwardPlan` counts them (`held`,
  `heldUntil`), Send's own run included, and `still` checks both again.
  - Send no longer forwards at once. Its toast says what `forwardPlan` will do once the 10 minutes are up, for the orders
    sent: "Its emails go to <address> in 10 minutes, so you can still change the buyer." (only those that will: "The emails of
    2 of them go…"), "Its emails aren't forwarded: <buyer> has <address> too. Take it off the buyer it isn't for…", or "It
    didn't come to an inbox FAFO reads with its password, so its emails aren't forwarded." `fwdAfter` sets a run for the first held order's time, from any run that finds one; `fwdAfterRun` is a plain run
    (waiting for email sync, Clean emails and a copy that has caught up, `res.waited`, so a change made on another device in the
    10 minutes counts), then toasts what went for the buyers Send sent orders to (`FWD.picked`, kept while a run waits, dropped
    an hour after their time).
  - An order sent by hand in the last week (`fwdByHand`: `shareTo.by` "hand") is forwarded whatever its age, as Send's own run
    did, so a lock during the wait (which forgets `FWD.picked`) can't drop one placed or delivered long ago.
  - An order moved, or Stop sending, within its 10 minutes forwards nothing to the first buyer.
- **Settings → Orders sent to buyers** says each buyer's address gets every order sent to that buyer, and that an address is
  one buyer's only; each row adds "N orders" and "shipping to N people", and every buyer saved with a shared address says
  "**Not forwarded:** <buyer> has this address too, and FAFO forwards no one's emails to an address two buyers have. Press × on
  the buyer it isn't for: the other keeps it." (its × "Take <address> off <buyer>"); the toast names who keeps it ("<buyer>
  keeps <address>: their orders' emails go there from 3:52 PM": theirs from the ×, whose entry's `at` becomes now, so a × on
  the wrong row can be put right in the 10 minutes). The Dashboard's row note says so too, and "Its emails go to <address>
  from 3:42 PM" while it waits.
- **Tests:** `send-to-buyer.test.mjs` (the sharers by case, +tag and Gmail's dots, `forwardPlan`'s `taken` for both and the
  other's going once one is taken off, `held` by the order and by the address, Send's run waiting, an order sent by hand
  forwarded whatever its age and one an address gave not, the run after the wait waiting for a copy behind and keeping the
  picks, then taking a pick delivered weeks ago but not one moved meanwhile, another buyer saved with the address or the
  address set again mid-run), and `fwd-buyer.test.mjs` (in CI after Send to buyer's invoice), which runs the page in Chromium
  as the web version (the field waiting for a pick and following it, the refusals and Send saving nothing, a shared address on
  its own buyer, orders for several people, the change lines, a dropped pick, `at` kept on a name change, leaving a shared
  address with and without the tick and the toast naming who lost it, Settings, the Dashboard's note) and as the desktop app
  with `pvDesktop` stubbed (Send's toast for a shared address, an order from no inbox FAFO reads and some of several from one;
  a shared address forwarded for neither, then × in Settings, the other's 10 minutes and their going; Send's 10 minutes, then
  the forward and its toast; an order moved within them; lock, also while Send's request is out: no error and no toast).
  `export-formats.test.mjs` waits for a closed window to leave the page before opening Export again (CI once read the fading
  window's note).
- Nothing gains a field: `FWD.picked` is in memory.
- Not changed, for the owner to decide: a remembered address ("Also send future orders…", ticked to start) still gives any
  order at that street and ZIP, whoever it ships to, to that buyer, whose emails then go too; and moving one order of a building
  leaves the first buyer's other orders there with them.

From 1.9.163 the Dashboard's **Delivered** lists the most recently delivered first (the owner's request, 2026-12-06, with a
screenshot of the Dashboard on Delivered, Overall: "When delivered is selected, filter the deliveries from recent to earliest
from top to bottom. I should see the recent ones first."). Every other filter (All, Needs attention, Placed, Shipped,
Arriving, Canceled) keeps the newest order first, as before.
- **The order** (`byDelivered`, `deliveredSortKey`, run in `renderOrders` after the usual sort when `UI.orderStage` is
  "delivered"): the day the row shows ("Delivered Fri, Dec 4", `orderDeliveredDay`, from `deliveredDayOf`, below; a
  date-only value as that day, a full time as its local day), newest first; within a day, the later time first (a full
  delivered time, else the store's delivery email, `dates.deliveredReported`), then the usual order. Orders with no
  delivered day (added as Delivered, or moved there by hand before 1.9.163 with no email status before) come last,
  newest order first.
- **Moved to Delivered in the order editor:** its Save writes today as the order's `markedDelivered` (YYYY-MM-DD, a new
  field) when an order that wasn't Delivered is saved as Delivered, and "" when one is moved off Delivered there (the
  review of 1.9.163: it kept the day of its last email status, so one that shipped by email and was marked Delivered by hand
  showed and sorted as "Delivered <the day it shipped>", and one with none went last). An order added as Delivered gets
  none (it may be an old one typed in).
  - `deliveredDayOf(o)` (in the SHARE block, which `send-to-buyer.test.mjs` runs on its own) is the one reading of the
    delivered day: `dates.delivered` (the store's, or an email's time), else `markedDelivered` (only while the order is
    Delivered), else `statusAt` (the day of its last status from an email or a seller's alert). `statusAt` beats a mark only
    when it's 2 or more days later: it's a UTC day (an email's time, sliced) and the mark a local one, a day ahead on a US
    evening (the third review: marked at 9 PM after an 8:30 PM email it read as tomorrow). An email or alert that delivers an
    order writes `dates.delivered`, which wins outright; the 2 days decide a mark a FAFO before 1.9.163 left when it moved
    the order off Delivered, after which an email or alert moved it on (`statusAt`) and that FAFO's editor moved it back to
    Delivered, writing no day (or a sync conflict on `dates` dropped its `delivered`). A status only one UTC day after such a
    mark leaves the mark. A mark that isn't a real day reads as none. The row's line, the details' Delivered
    (`orderDelivered`), the sort, Send to buyer's delivered date (`shareDatesOf`), forwarding's week after delivery
    (`forwardPlan`) and the phone's `deliveredAt` read it.
  - Its own field, never `statusAt`: the second review found that writing `statusAt` made an order set to Delivered and
    then Canceled by hand read as canceled that day (`recentlyCanceled`: Needs attention, a cancel alert to the desktop and
    the phone, that day sent to a buyer as when it was canceled). Canceling or other statuses by hand write no day, as
    before.
  - Not changed: Shipped or Arriving set by hand write no day either, so `orderStuck` still counts from the order's last
    email status, or its order date (older than 1.9.163).
- Search, the store and inbox filters and Showing (by the order date) narrow it as before. Shift+click and Select all go by the order shown
  (`ORDERS_SHOWN`).
- **Tests:** `dashboard.test.mjs` (in New York's time zone: a store's day, an email time just after midnight UTC (the
  evening before there), `statusAt` only, a day's reported time, none; Shift+click over the first three; a search; All
  and Shipped as before; with the clock at Sun, Dec 6, a shipped and a placed order moved to Delivered in the editor first
  with that day, in their details and their Send to buyer dates too, one already Delivered renamed there keeping its day,
  a store's day winning, and one set to Delivered then Canceled there with no day, not under Needs attention; at 9 PM one
  marked after an 8:30 PM email keeps that evening's day, an older mark loses to a status days later, and a mark that isn't
  a real day reads as none). The clock is
  fixed before the page loads (`vault`'s `fixed`), as one that jumps later trips its idle lock. It fails if the newest page
  has no `byDelivered`.
- Orders gain `markedDelivered`, which 1.9.112 syncs as it is.

From 1.9.164 the seller's FAFO sends **each order's tracking numbers with its order alerts** (the owner, 2026-12-07, after a
buyer's order showed no tracking: "Add feature to where all Buyer's can see tracking number if they got a checkout or if I send
it to them"; the worker section above). A checkout on an account the seller gave a buyer reached that buyer's Dashboard with its
steps only; Send to buyer (1.9.138) already sent tracking. The order that prompted it had been sent to its buyer and then, 26
minutes later, to another buyer: sending an order to someone else moves it, so its steps and tracking went to them (the owner
was told to send it back).
- **What goes** (`reportOrderAlerts`, desktop only, as before): a step carries the order's numbers (`alertTracking`: five at
  most, `{number, carrier}` only) when they're news for this copy: `o.buyerTrk` (a new order field, synced) is what this
  seller's FAFO sent, as JSON of [number, carrier] pairs, and numbers it already sent don't go again with a later step (the
  second review of 1.9.164: by then another of the seller's computers may have changed them, and a step without `tracking`
  leaves the worker's as they are). A step that goes without them notes `"[]"` when nothing was noted. When only the numbers
  changed after something was noted (a second package, a number taken off), the order's current step goes again as
  `trackOnly`, whatever the order's age (a preorder placed months before); numbers never noted (`buyerTrk` unset: an order
  alerted before 1.9.164) go once for an order with something in the last `ALERT_TRK_DAYS` (60, as the worker keeps alerts:
  `alertLastDay`, the newest of its date, `statusAt` and its steps' dates). A request that fails marks nothing.
- **Only from a caught-up copy** (the review of 1.9.164: two seller computers, one behind on sync, sent its older list and put
  back a number taken off on the other, for good): as Send to buyer's `shareWait`, with sync on the numbers go only while
  `sellerCaughtUp()` and no round runs. Behind, the steps go without `tracking` (the worker leaves the order's alone), a
  `buyerTrk` that was unset becomes `"[]"` (one noted stays) and no trackOnly goes; `OALERT.trkWant` asks for a round
  (`syncSoon`), and `alertTrkSynced`, from `syncExclusive` with the others, runs it again once one has caught up, which sends
  the numbers as trackOnly, whatever the order's age. Within the
  30 seconds `sellerCaughtUp` allows, both computers changing the numbers differently is left: the merge then keeps one side's.
- **What the buyer sees:** the page asks `GET /alerts?trk=1&since=` (the worker gives an alert's tracking only to pages that
  ask), from the oldest of `sellerSince`, `sellerDetSince` and its own synced `sellerTrkSince` (from `SELLER_TRK_FROM`,
  2026-12-07, the first time; only a 1.9.164+ page moves it), as 1.9.138 added `sellerDetSince`: a buyer's device still before
  1.9.164 reads those rows without the tracking and moves both older cursors past them (the second review of 1.9.164), so the
  rows are read again, bringing only details (`applySellerAlerts`' `seenBefore`: nothing is added, moved or notified again).
  `sellerDetailsApply` takes a row with no `shipTo` or `shipAddr` (an alert's tracking) as leaving them as they were:
  what the seller sent before, or what the buyer typed. The tracking line shows on the order, as for orders sent with Send to
  buyer; Settings → Alerts' note says the order comes "with an alert, and its tracking number once it ships" and that the
  tracking numbers show in FAFO only (not the Discord posts), and the seller's Settings → Order alerts for buyers names them.
- **Not changed, for the owner to decide:** a checkout on a buyer's own account (their own Target or Costco store login,
  Pokémon Center's own email) gets its tracking only from that buyer's own email sync, in the desktop app: a web-only buyer,
  or one whose account's mail reaches no inbox their desktop syncs, sees none. The seller could sync those inboxes in their own
  FAFO (Submit sends their inbox access) and use Send to buyer with Also send future orders, or a later change could route
  such orders by `billing_accounts`.
- **Tests:** `alert-tracking.test.mjs` (in CI after the forwarding one's): `reportOrderAlerts` run outside the browser (a step
  with its numbers, five at most, and the next step without them once sent; trackOnly once when they change and none when they
  don't; a real change on a preorder placed 78 days ago, numbers that went nowhere yet for one shipped this week but not one idle
  70 days; a copy behind sending its steps without tracking and noting "[]", then the numbers once caught up, also for a preorder
  placed 70 days ago set to Shipped by hand; an order from before 1.9.164 once, back 60 days, none without numbers or older; a
  failed request marks nothing), and the real page in Chromium as the buyer's (`trk=1`, an alert's numbers
  on the order and the Dashboard, a second package by the update row, a typed ship-to kept, numbers taken off, Send to buyer's
  ship-to kept under an alert's tracking-only row, rows without tracking changing nothing). `billing.test.mjs`'s event has
  no tracking (its orders have none), and `send-to-buyer.test.mjs` reads the `trk=1` address and `sellerTrkSince` (an older
  page read the steps without their tracking and a later row, and both older cursors are past them: the tracking still comes,
  nothing is added or moved again). The worker's
  `e2e.mjs`: tracking on every row of an order, cleaned, none with none, and none of it without `trk=1`, the same numbers
  moving nothing, trackOnly (the update row moved on, no step written, posted to Discord or written again once cleared, numbers
  taken off, an account given to no one or from before it was given out writing nothing), Send to buyer's ship-to, address and
  dates kept (for every page), an event without tracking changing none, the purge after 60 days, and (payments on) trackOnly
  never billing or voiding a line.
- Orders gain `buyerTrk`, and settings `sellerTrkSince`, which 1.9.112 syncs as they are.

From 1.9.165 the Dashboard can **sort by address** (the owner, 2026-12-07: "Add feature in Dashboard to be able to sort orders by
addresses"; from a mockup, their choices: "just newest first and address A-Z", "Apartments should count as one", "Allow search bar
feature to be able to sort out addresses").
- **Sort** (`.o-sort`, in the toolbar before Delete N canceled; only while orders are shown): chips Newest first (as before, the
  default; on Delivered, 1.9.163's order) and Address A–Z (`data-act="order-sort"`). The choice is this device's own, as the
  Showing period is: `S.settings.orderSort` ("newest" or "addr", `orderSortOf`), in `LOCAL_SETTINGS`, so never synced.
- **An address is its building** (`orderAddrOf`, memoised by the saved `shipAddr` in `ORDER_ADDR_MEMO`, which locking clears):
  Send to buyer's `shareAddrKey` of it as `orderAddrPrep` writes it, without a country line after the state and ZIP (United
  States), so Jig's spellings of one building (Dr and Drive, a unit on a line of its own, Jig for Pokémon Center's bare number) and
  its apartments and suites are one. None for an order with no address.
  - `orderAddrPrep` writes what the key would miss, none of it changing which building an address is: runs of spaces as one; ½ as
    1/2; unit words as USPS writes them (Apto and Apartamento as Apt, Edif as Bldg, Piso as Fl, Oficina as Ofc, PMB as #); a state
    written out as its code (Texas as TX, D.C. as DC; not a city named like a state right after the street with no state written,
    1600 Pennsylvania Ave NW, Washington 20500, which stays as written); no ZIP+4; a comma before the state.
  - A part that's only a unit (Apt 4, Apt 4 B, Bldg 3 Apt 4, 2nd Floor, 2do Piso, PH 2, Rear; `orderUnitPart`, only for a part of
    40 characters at most, as its pattern backtracks for hours on a long run like Fl1-Fl1-…-Fl1.) goes when another part has a
    house number: digits at the start (`ORDER_HOUSE`: 12, 12B, 12-14, 1234-A or a grid number, never an ordinal, 1-A or 7-Eleven),
    the street's number written as a word (below), or after a street word in Spanish and a name (`ORDER_CALLE_NO`: Calle Luna 12,
    Calle Luna #12); never a road's # or kilometre (Hwy #59, Carr 2 Km 1.3) or a town's, park's or company's name (Three Rivers,
    Two Rivers MHP), so a park's Lot 5 beside them stays. One that's only #N goes only where a part starts with a house number and
    has a street type (Calle Luna, #12's number is the house's; so it is beside 1-A, 2do Piso or 7 Seas Logistics).
  - Units at the end of the street's line come off (`orderUnitsOff`: the key's own, and `ORDER_UNIT_END`'s 2nd Fl, Upper, Lower,
    Rear, Bsmt, PH 2, Apt 4 B, Flr 3; not Front or Side, which can end a street's name), from a part that starts with a house
    number, while a street type is left before them; after a street word in Spanish only where the house number comes right
    before it or its direction (`ORDER_CALLE_LEAD`: 150 Calle A Apt 4, 513 N Calle A Fl 2; not 2da Calle #12, 65 Infanteria
    Avenida #12 or 12 de Octubre Calle #5, where the number before is the street's name and the # is the house's).
  - A house number written as a word (One, Two or Three: no further, as streets are named Seven Mile Rd and Ten Eyck St) is read as
    digits on the one part that starts with one and has a street type, never the city (the part before a state of its own: Two
    Harbors, Three Lakes), and only where no other part has a number (N85W16110 Appleton Ave, Box 12, Hwy 59, Calle Luna #12, 7
    Seas Logistics) and no unit line is a park's Lot or Space or a #N line; the header writes the word back.
  - An address longer than 300 characters isn't read: it's its own group, by its text.
  - A Puerto Rico street address with no urbanization is read when it's only its street and city (`shareAddrKey`'s third
    argument, `{noUrb:true}`, the Dashboard's only): the same street and number in two urbanizations, written without one, read
    alike anyway, and a line beside them could be an urbanization written without Urb (Alturas de Monte Brisas), so with one it
    goes as written (below), a company line too.
  - A condominium or urbanization line with units at its end (Cond Ashford Apt 1105, Cond Parque Bldg 1 Apt 4) is the
    condominium: its key is taken again without them, as many as it has.
  - A unit on line 1 of a street with no type (100 Broadway Apt 3) keeps its own group, as `shareAddrKey` keeps it (it can't tell
    12000 N RM 620 from a room).
  - The key takes the first part that starts with a house number and has a street type for the street, else the only one that
    starts with a number. The Dashboard goes by it only while no other part could be the street (`orderAddrDoubt`): two parts
    that start with a house number and have a street type (3 Rivers Credit Union over 456 Oak Ave), or one with no type beside a
    part with one (7 Seas Logistics over One Ocean Ter or Calle Luna) go as written (below).
  - **What the key still can't read**, or whose street it can't tell (a house number after the street, Calle Buena Vista #12; by
    the kilometre, Carr 2 Km 1.3; on a line of its own, HC 1, #15; a grid number, N85W16110 Appleton Ave; a letter after a hyphen,
    1234-A Oak Ridge Dr; no ZIP; Puerto Rico with no urbanization and more than its street and city; two lines that could each be
    the street) goes by its parts as `orderAddrPrep` left them, the street's units off, written as they are (`orderAddrRest`).
    Nothing else comes off or is rewritten, as it could be what tells two houses apart, so a company line stays there, and a line
    that's only a unit where no part has a house number the Dashboard can tell (Four Main St, Apt 4). Its key is those words
    (`orderAddrText`: no case, accents or punctuation, but a decimal point or a fraction's slash between digits stays: Km 1.3 isn't
    Km 13). The third review found 3ef28f5's version of this merging Calle Buena Vista #12 and #14 (it took the house number for a
    unit), Km 1.3 and 13, and 123½ and 123, and splitting and naming apartments. The fourth found 020736c's reading One, Two or
    Three on a town (Two Harbors, MN: every Box, Lot and rural number there one group), a mall's or a company's line, dropping a
    park's Lot line beside a town or road named so (or Hwy #59), a #N line beside 2do Piso or 1-A, and the # after 2da Calle; taking
    a company's numbered line for the street; splitting 2nd Fl or Upper on the street's line from its building; and a pattern
    that backtracked for hours.
  - Fuzzes: 700 made-up buildings written 12 ways each (units, Jig's spellings, company lines, capitals, ZIP+4, United States
    lines, a state written out; with two generators of random numbers) and the third review's 2,456 hostile writings (Puerto
    Rico's addresses street first and by the kilometre, #N lines, house numbers in words, grid numbers, condominiums, North St,
    halves) put no two buildings in one group, and split only house numbers written as words past Three and One, Two or Three
    with a #N line of its own (One Main St, # 5: a #N line can be the house's, so the word isn't read there). Every writing in them
    has its city: one building written with and without its city line (88 Lakeview Ave, FL 33602) is two groups, as the city is
    in the key. 20,000 random address-like strings and crafted ones (that run of Fl1-, 10,000 spaces, 20,000 hyphens) each take a
    few milliseconds at most.
  - `shareAddrKey(addr, at, opts)` takes an optional object it fills with what it read, as written (`line1` without what the key
    leaves out, `urb`, `city`, `st`, `zip`), and the Dashboard's `opts`; without `opts` its return value is unchanged (6,871
    made-up addresses gave the same keys as 1.9.164's, with and without the object), so Send to buyer, forwarding and the Excel
    export are as before.
- **Address A–Z** (`renderOrders`): after the filters and the usual order, each address's orders together in that order, the
  addresses A to Z by the street's name, then the house number, then the city, state and ZIP (`orderAddrSortKey`, `natural`:
  88 Lakeview Ave before 1234 Oak Ridge Dr; a half number is the house number's: 123, 123 1/2, then 125 Main St; so are a grid
  number, under Appleton for N85W16110 Appleton Ave, a letter after a hyphen, under Oak after 1234 for 1234-A Oak Ridge Dr, and a
  word, under Main as 1 for One Main St), the orders with no address last. `ORDERS_SHOWN` is that order, so Shift+click, Select all, Ctrl+A and dragging go by what's shown.
- **Each address's header** (`orderAddrHeadHTML`, `.o-ahead`): the building as its key read it (`orderAddrLabel`: `at`'s line 1,
  then the urbanization, city, state and 5-digit ZIP, written as the Excel export writes an address, `oxCanon`), so a company
  line before the street, a unit, a bare number or a unit taken for the city (501 Pine St, Apt 3, SEATTLE WA 98101) never
  stands in for the building, and Puerto Rico's urbanizations stay apart (one with no city line after it isn't written twice). For
  an address the key can't read, its parts as `orderAddrRest` writes them (above): a company line there (before a Puerto Rico
  street with no urbanization, or beside Four Main St), or a unit with no house number the Dashboard can tell, can show.
  The header shows the way most of its orders in the period, inbox and
  store write it (so it reads the same whatever the status or search; a store picked can change it); "N orders", their
  total without the canceled ("(1 canceled not counted)", or "1 canceled" with no total), "To" the names (three at most, then
  "and N others"), "written N ways" when its orders write it more than one way (apartments count), and **Select N**
  (`order-sel-addr`, by `ORDER_GROUPS`), which ticks or unticks its orders; `syncOrderSel` keeps it in step. The label is a
  heading (level 2) for screen readers, and Select N's name starts with what it shows ("Select 3 orders to …", WCAG's label in
  name). Its words are `--ink-2` (`--ink-3` is under 4.5:1 on `--sheet-2`; lowest 5.8:1).
- **The search box finds addresses** (its placeholder "Search orders or addresses"): an order whose address as written, or its
  header's words, has what's typed from the start of one of its words, without case, accents or punctuation (`addrSearchText`:
  "1234 oak ridge dr austin" finds "1234 Oak Ridge Dr, Austin", "aus" finds Austin, "tin" doesn't: a row doesn't show its
  address, so a match inside a word would look random), beside what it found before (store, item, order number, name, buyer,
  card). Typed punctuation alone finds no address, and searching one apartment doesn't bring in the rest of its building (its
  header doesn't name it), though a number typed last also finds the longer ones it starts (apt 1 finds Apt 12 and Apt 1105
  until more is typed after it, as in apt 1 boise).
- **Tests:** `address-sort.test.mjs` (in CI after the tracking one's) runs the page in Chromium on made-up orders: the Sort row,
  the groups and every header's words, Jig's spellings and two apartments as one building, the same street in another ZIP, no
  address last, Shift+click, Select all, Select N and dragging across headers, a status and a store picked, the search (as
  written, as a header says it, any case, accents, punctuation), an address changed, three names at most, the choice kept across
  a lock and a reload and never in what sync sends, the addresses forgotten at lock, the words' contrast in all five themes, and
  phones 375 and 320 px wide; and the shapes the review found: a grid address and Jig for Pokémon Center's bare numbers with their
  units, "City ST ZIP" with no comma and a unit on its own line, a company line, Puerto Rico's urbanizations, a United States
  line, half numbers, streets with no type, and searching one apartment; and the second review's: two streets after one floor
  line, Puerto Rico's urbanizations with the state written out, an unreadable address's apartments, a city on the state's line,
  condominium lines (first, second, or the apartment on the street line), an urbanization with no city line, and apt 1 finding
  Apt 12; and the third review's: houses written street first, by the kilometre, on a line of their own or by Wisconsin's grid,
  half numbers, North St and N St, unit words in Spanish, condominium lines with two units, private mailboxes, D.C., no ZIP,
  house numbers in words beside a company line, Puerto Rico with no urbanization (with a company line, and urbanizations written
  without Urb), and Send to buyer's key as it was; and the fourth review's: towns named Two Harbors, Three Points and Three Rivers
  (a Box, a Lot or Space in a park, a house number after the street, a rural number), a company named One Way Courier over grid
  addresses, a park's Lot beside Hwy #59 or Two Rivers MHP, #N lines beside 2do Piso and 1-A, 2da Calle #12 and 65 Infanteria
  Avenida #12, 513 N Calle A Fl 2, two companies' numbered lines, 2nd Fl, Apt 4 B and PH 2 on the street's line, a two-family
  house's Upper and Lower, a city named like a state, 1234-A's place, and crafted addresses read at once. It fails if the newest
  page has no `orderSortOf`.
- The release note says apartments and spellings "usually" count as one: streets with no type keep their line-1 apartments apart.
- Settings gain `orderSort`, this device's only.

From 1.9.166 the Dashboard's Address A–Z reads the shapes the fifth review of 1.9.165 found (the owner, 2026-12-07: "Can you just
merge what you have now then work on it after the next reset"; worked on 2026-12-08). Only the Dashboard's reading changes:
`shareAddrKey`'s key is as it was (518,553 calls over four corpora, with and without `at` and `noUrb`, gave 1.9.165's keys).
- **Units on a street word in Spanish** (`orderUnitsOff(x, hash)`, `orderHashUnit`): unit words come off every street line (Apt,
  Ste, Fl, Upper…), El Camino Real's too, where 1.9.165 left them on any line whose Spanish word wasn't right after the house number
  (every apartment there was a group of its own). A bare #N stays only on a line that ends with its Spanish word (65 Infanteria
  Avenida #12, 12 de Octubre Calle #5, 2a Calle #12), where the number before can be the street's name and the # the house's; on
  El Camino Real, Calle Primera or Avenida Encinas it's a unit (1234 El Camino Real #7 is the building's). `ORDER_CALLE_LEAD` is gone.
  A dot inside a word goes first (Jig's 123 Main St Uppe.r), as the key takes it off.
- **What could be the street** (`orderStreetish`): a part that starts with a house number (`orderHouse`: not a park's name; with a
  name after it, `orderNamed`, not 12 B), with a number or ordinal written out or in digits and a street type (One Ocean Ter,
  Twelve E Meadow Rd, 2nd Ave), with its street word (Calle Luna, Ave Ponce de Leon 1555), or with its number after a street type
  (Main St 123, Hwy #59; a unit's number doesn't count: Sunset Ridge Apt 12). A name, complex or company with a street word (Pat
  Park, Liberty Park Apartments, Lakeview Medical Center) isn't one, so beside 100 Broadway or 350 S 400 E it no longer sends the
  address as written (1.9.165 split those, 122-158 writings per 4,000 buildings).
- **`orderAddrDoubt(p, part)`** (`part`: the part the key took, which `shareAddrKey` now puts in `at`, "" for a box) sends an address
  as written when more than one part could be the street (a company's line over any street: 3 Rivers Credit Union over 100
  Broadway, Main St 123, 350 S 400 E, Calle Luna, the street first; 7 Seas Logistics over N85W16110 Appleton Ave or 1234-A Oak
  Ridge Dr), when the key took the town or a park's name, or when a line that's only a unit is left (prep keeps one only where no
  other part has the house: Lot 5 beside a park, #12 beside Calle Luna, 2 Flr), which the key doesn't read.
- **The part before the state** is the town when it's a number and one word (2 Harbors, 29 Palms, 7 Points: `orderCityStreet` is
  false), never a house number there, so its boxes, lots and houses the key can't read stay as written, each apart; a street with its
  city on its line, or with no city line (456 Oak Ave Fort Wayne, 456 Oak Ave), has more words and counts as a street. A house's header
  names a town written with digits (`SHARE_DIGIT_TOWN`, only in `at`), which isn't in the key.
- **Parks** (`ORDER_PARK_NAME`: MHP, MHC, RV Park, Mobile Home…, Trailer Park…, Manufactured Home…, Campground): a park's name is never a
  house number or the street, so its Lot, Spc or Unit lines stay, on their own line or the park's (4 Seasons MHP, Three Oaks RV Park
  Lot 5). Lots at a park's street address (1234 Oak Ridge Rd Lot 12) are one building, as apartments are.
- **#N lines** (`ORDER_HASH_NUM`, only a bare #N; #fl5 is Jig for Pokémon Center's floor, a unit) go only where one part could be the
  street and it starts with a house number whose #N is a unit (100 Broadway, #4); beside a company's line, 1-A, 2do Piso, or a street
  named by its number (65 Infanteria Avenida, #12) they stay.
- **A state written out** is read as its code when the ZIP is that state's (`zipStateWarning`): Two Harbors, Minnesota 55616 and 88
  Lakeview Ave Austin, Texas 78745 are read; Washington 20500 (DC's ZIP) and Indiana 15701 (a Pennsylvania town) stay as written.
- **Known limits, all as in 1.9.165:** a company's line over a two-word street with no city line (3 Rivers Credit Union, 100
  Broadway, NY 10006) still reads the company, as the part before the state is read as the town; so does one over a street numbered
  in words with no type (One E Broadway); a park named Estates with digits (Lot 5, 3 Rivers Estates) reads the park; Jig for Pokémon
  Center's Spc line on a street numbered in words (Two Penn Plaza, Spc 19) stays apart, as it could be a park's space.
- **Checked:** the four corpora of the fifth review (3,000 to 4,000 made-up buildings each, as stores and Jig write them) gave no new
  merges, 172 to 284 split buildings back together, and one new split (a city on the street's line, as with the code); the merge
  fuzzers (random joins, the company and street matrix, made-up households) found none 1.9.165 didn't; crafted long addresses still
  take a few milliseconds at most.
- **Tests:** `address-sort.test.mjs` adds the fifth review's shapes (skipped on a page before 1.9.166, and it fails if the newest page
  has no `orderStreetish`). Nothing gains a field.

From 1.9.167 the app has **Target Raffle** (the owner's request, 2026-12-07, with their answers: a new download is OK, the
website shows what desktops found, inboxes are checked on every sync and with a button, never an "Ordered" status, wins only,
and a buyer sees the account only for wins in their own inboxes), right before Settings ("Raffle" in the phone's tabs).
- **Where wins come from:** desktop 16 checks each mailbox after its email sync (once in 5 minutes) and with Check inboxes
  (`raffleCheckBox`, `findRaffleWins` with `RAFFLE_RULES` and `raffleSkip`); the page decides what a win is and reads the
  product, the deadline (its zone and year: `raffleDueFrom`), when it was won (the server's INTERNALDATE decides: `raffleWonAt`)
  and the account (`raffleAccount`: from To is `af:"to"`, else `"guess"`), in the pure block `RAFFLE-START`…`RAFFLE-END`
  (`raffleWinFrom`). Wins on accounts the seller gave a buyer: the seller's FAFO reports them (`reportRaffleWins`, Order alerts
  for buyers on, only `af:"to"`, never one found in Spam unconfirmed, a product carrying the account sent blank) and the
  buyer's FAFO polls them (`pollSellerRaffle`, `GET /raffles`, `raffleSince`, merged by the pure `raffleMergeSeller`): the
  product and the deadline only.
- **The data:** settings `raffleWins` (`{key: {v:1, src:"own"|"seller", …}}`), `raffleTold` (the seller's results),
  `raffleChecked` (per mailbox when a desktop 16 last checked it, and `old` from desktops before 16), all merged per entry, and
  `raffleSince`; `raffleView` this device only (`LOCAL_SETTINGS`); inboxes `raffleOk` per device (`SYNC_DEVICE_FIELDS`).
  **Rules every later page keeps** (devices keep 1.9.167 for weeks): every `raffleWins` entry keeps a finite `won` in ms; 600
  entries and 60 days never change (more goes under a new key); tidy (`raffleTidy`) deletes only by those and never rewrites
  what it doesn't know (`raffleV1` is only for acting); a new kind of entry, or a new reason not to pass a win on or post it,
  takes a new `src` or `v`, never a new flag on a v1 entry; `raffleTold`'s keys are `raffleWins`'; `raffleChecked`'s values are
  numbers. (1.9.168 deletes the seller's v1 entries, which the worker serves no more: below.)
- **Multi-device:** checks, the seller's report, the buyer's poll and Discord posts run only from a copy that has caught up
  (`raffleCaughtUp`, `raffleWait`, `raffleSynced` in `syncExclusive`'s finally; the automatic check asks again before each
  mailbox, as an email sync meanwhile holds merges back, and Check inboxes waits at most 20 seconds at its start, then goes
  anyway; 1.9.168's exception: a mailbox with a Target order held there is checked while a window or an email sync keeps the
  copy from merging, which can announce again a win another device found meanwhile, the fifth review's nit); each device notifies
  only for wins its own apply added (`raffleNotify`); a win's folder and warning only improve (`skipped`: moved out of Spam, it's passed on); at 600
  wins a check doesn't look past the oldest kept.
- **Discord:** Settings → Target Raffle (`#s-raffle`, after Backups; the owner: "Can you move that 'post in discord' into
  setting"): the link (kept on the worker, shown masked), Send test, Save, Turn off and sample posts; the tab says whether new
  wins post. Every device posts its open wins through `POST /raffles/mine` (`raffleHookReport`); the worker posts each once.
  The worker's 400 and 429 words show as they are; a 5xx is "The license server couldn't take it just now. Try again." and a
  401 "Your license wasn't recognized."
- Clean emails never offers a win (`CLEAN_PROTECT`, `SPAM_KEEP`). `parseCardTable`'s byte order mark is written as an escape,
  so the page has no raw invisible character.
- **From the review of 1.9.167:** Check inboxes' toast counts new wins as the notification does (`raffleFresh`: a second email
  about a win already kept isn't one), also those the automatic check after an email sync adds while the button runs (each of
  its calls hands them over as it applies them, `RAFFLE.handoff`; what it added before the press was announced then and isn't
  counted again); every check announces the wins each answer adds as it's applied (`raffleNotify` in `raffleCheckBox`, before
  the next await), so a lock or FAFO closing before a run ends loses no open win's notice (it would be kept and never
  announced, as `raffleSkip` hides it from later checks). The exception is a past win counted only by Check inboxes' toast
  (one it found, or one an automatic check added while it ran): one locked away before that toast is kept and listed but never
  announced. A win whose emails two calls or runs find is announced once (`raffleFresh`). A known limit for a page that raises
  `RAFFLE_PV`: a check reads the older parse's wins again with the rest, 200 a call, newest first, so another email of such a
  win that comes in an earlier call than the win's own (when the check needs more than one call: over 200 wins to read, or a
  call that ran out of its 120 seconds before the win's own email, as on a slow server or for one in Trash or Spam, which are
  read after the main folder) reads as a new win and is announced; holding new wins out of the vault until then, tried in
  review rounds 5 to 7, could keep a busy mailbox's wins out for good, so that page decides how to handle it. The notification
  has one tag, so each replaces the last: it lists every win still open that this FAFO announced in the last day (across a
  lock, since FAFO started; the vault keeps 600 at most), the newest first (`RAFFLE.told`), and the toast names the one new
  win, or counts several. Each vault opened starts with none of the last one's checks, notes or timers (`scheduleRaffle` runs
  `raffleReset`, so also after Erase vault or a restore while unlocked), and the tab's notes about checks name only mailboxes
  still saved in this vault (a refused check's note shows while the inbox it was refused on still has that mailbox, or another
  copy of it with an app password does, until that copy's next check; it goes once that inbox's address is changed to another
  mailbox or it's deleted). A desktop before 16 gets no "FAFO looks in each inbox…" under its banner; and the keyboard's focus
  stays on Target Raffle's controls across their redraws (`raffleFocusOf` and `raffleFocusBack` in `renderMain`, by data-act,
  data-id and place), with Check inboxes and Settings' buttons marked busy by `aria-disabled` (`.btn[aria-disabled="true"]`
  looks as `disabled` did), Turn off's focus going to the link field, as does the tab's link to Settings.
- **Tests:** `raffle.test.mjs` (in CI after the address sort's; it fails if the newest page has no `RAFFLE-START` block): the
  pure block in node (the reading, tidy, the sync merge of the four settings, Clean emails' protection), the web version
  against a pretend license worker (wins seeded by sync, a seller's wins, Settings → Target Raffle, the keyboard's focus,
  phones at 375 and 320 px), and the desktop app with `window.pvDesktop` stubbed as desktop 16 and as 15 (with wins too).
  `clean-rules.test.mjs` (`HAS_RAFFLE`, by the page's `RAFFLE-START`, so a reworded protection still runs it; the newest page
  must have it) runs win emails in the Inbox and Spam through the desktop's own `scanPromos`, Scan and auto-clean: none is ever
  offered or moved, with Clear all of Spam on and off.
- Settings gain `raffleWins`, `raffleTold`, `raffleChecked` and `raffleSince` (which 1.9.112 syncs as they are), `raffleView`
  (this device only), and inboxes `raffleOk` (per device).


From 1.9.168 Target Raffle is **kept apart from buyers**, and has **minimized sections** and **Date and Product pickers** (the
owner, 2026-12-08, with screenshots of wins marked "Passed on to the buyer who has it · …" and a By product list of 126 wins:
"Keep Target Raffle separate from buyer's link accounts", "Enable a feature to minimize product category so I don't have to
scroll all the way down", "enable a way to filter date+product, not all products in that date", then "give option for buyer to
minimize/maximize one section at a time and then an option to minimize/maximize ALL"; asked, they took back the wins already
passed on, and approved the mockups as drawn).
- **Kept apart:** the owner's FAFO no longer reports wins (`reportRaffleWins`, `raffleToReport` and `raffleSig` are gone) and a
  buyer's no longer asks for them (`pollSellerRaffle`, `raffleMergeSeller`, `raffleBack` and its listeners are gone; the worker
  keeps none and serves none, above). Rows show own wins only (`raffleRows`, `raffleCounts` and so the sidebar's count, and the
  Discord posts, `raffleHookItems`, which sends no `passed`): no "Passed on to the buyer who has it" line, no Sent to buyers,
  Seller's accounts or Your accounts count, the owner's note "Wins stay in your FAFO: none go to a buyer's FAFO, even on an
  account you gave them." (a buyer's has no sentence about sellers), and Settings → Order alerts for buyers and Settings →
  Target Raffle no longer mention them (its second sample post is an own win). `raffleLeaks` is gone from the page and the
  worker.
- **Taken back:** a buyer's FAFO deletes the seller's v1 wins (`raffleSellerKeys`, in the pure block; `raffleDropSeller`,
  through `raffleWrite`, so their `raffleTold` entries go too) only from a copy that has caught up (`raffleCaughtUp`, `raffleWait`
  "drop", `raffleSynced`): 10 seconds after unlock, and from `raffleTick` while one is there, as a device before 1.9.168 can sync
  one in later. It's an exception to tidy deleting only by 600 entries and 60 days, as the worker serves none any more: only a
  device that still has one (one on 1.9.167, or a first merge after sync is turned back on) brings it back, and the next tick
  deletes it again. While a round can't merge (a window open, email syncing, Clean emails busy: `syncBlocked`), waiting starts no
  round of its own (`raffleWantRound`, from `raffleWait` and `raffleTick`): each one downloaded the online copy only to wait,
  every 30 seconds (the first review of 1.9.168); sync's own round once the block ends runs what waited. On the owner's FAFO
  the same step rewrites the results 1.9.167 kept for the wins it passed on (r sent, updated or already, with the buyer's
  profile: `raffleToldPassed`) as `{at, r:"kept", s}`, keeping their time and sig, which 1.9.167 neither shows as passed on nor
  sends again (the second review: the owner's devices still on 1.9.167 kept showing "Passed on to the buyer who has it"); a result
  isn't deleted, which would make that page send its win again. Otherwise `raffleTold` is only tidied with its wins, while the
  owner's devices still on 1.9.167 store POST /raffles's "kept" answers there; `raffleSince` is written by nothing.
- **Minimize and maximize:** each section's header (`raffleHeadHTML`) has an arrow (`.rf-fold`, `aria-expanded`, "Minimize
  <day or product>" or "Maximize …") and minimizes or maximizes it anywhere on it (`data-act="raffle-fold"` on the header too);
  a minimized one keeps its counts, adds "· minimized" and shows no rows. Minimize all and Maximize all (`raffle-fold-all`, at the
  bar's right) act on the sections shown, each off by `aria-disabled` when there's nothing to do, so a keyboard's focus stays on
  it. A click on the header that ends a text selection, or a double click's second click, leaves it as it is, so a product's
  name can be dragged over and copied (the second review). What's minimized is this device's own, per view (`raffleMin` {date:[day keys], product:[product keys]}, 500 each, the
  newest last, in `LOCAL_SETTINGS`, so never synced), kept across a lock; a new day or product shows maximized.
- **Date and Product pickers** (`#rf-day`, `#rf-prod`, `.rf-pick`, as the Dashboard's inbox picker): each day with its wins
  (newest first) and each product by name, counted after the search and the other picker (`raffleRows`' `days`, `products`,
  `dayAll`, `prodAll`); together they narrow the list in either view (`RAFFLE.day`, `RAFFLE.pk`, cleared at unlock by
  `raffleReset`), with "Showing N of M wins: <day> · <product>" and **Show all wins** (`raffle-unfilter`, which puts the focus on
  the Date picker); the strip's counts never follow the pickers. A pick a search hides stays, at 0, with "No wins match … and
  these picks." and both ways back; one whose wins have all gone is let go. A picker changed from the keyboard keeps the focus
  (`raffleFocusOf`, by its `data-act`), and after a letter typed in a picker the redraw waits until no letter has come for a
  second (`rafflePickRedraw`, `RAFFLE_TYPED`; a click or an arrow key draws at once), as it replaces the picker and with it the
  letters typed so far (the second review: "Si" picked the first S, then an i). On a phone (900px or less) the pickers share a
  row and the buttons take the next. A win
  whose email named no product ("A Target drawing") has the key `|` (`raffleProductKey`), which no name folds to, so the Product
  picker can pick it and its section minimizes on its own (`""` is All products; until the first review of 1.9.168 it was both).
- **A win's notification** opens Target Raffle with no search and nothing picked, and maximizes the sections of the wins it lists,
  only those (`raffleOpenFromNote`), so the new win shows whatever was picked or minimized before.
- **Expired wins leave the list** (the owner, 2026-12-11: "Delete Raffles when it expires", from a mockup): `raffleRows` lists only
  open wins: a win (its emails grouped by `raffleSame`) is listed until its deadline, or with none until 2 days after its latest email
  came (`exp` on each row, `data-rf-exp`; the review of 1.9.168: judged by its first email alone, two emails a day apart left an
  empty list that said nothing matched). So a win leaves the list, the counts, the pickers, the sidebar's and phone tab's count and
  the search the moment its deadline passes (`raffleTick` draws the view again when the counts change or a row shown has passed its
  time, even when a redraw that only drew the sidebar already counted it), and the keyboard's focus goes to the same kind of control
  where the row was (`raffleFocusOf` keeps its place), else to a section's arrow or Check inboxes. A win with no deadline found says
  "No deadline found in the email · listed until Tue, Dec 8, 8 AM". It stays in `raffleWins`, unseen, until tidy drops it by the
  1.9.167 rules (60 days, 600 entries), so the next check doesn't add it again from the same email. The strip has no Open now (every
  win listed is open), the note ends "**A win leaves this list once its deadline passes.**", only past wins is "No wins to buy right
  now", and a past win a check finds is announced nowhere (`raffleNotify` has no "Found N past …" toast, and Check inboxes' toast
  counts only open ones). A day or product picked whose wins have all expired is let go (by the open rows, before the pickers and
  search narrow them). Discord posts were open wins only already.
- **SKUs** (the owner, 2026-12-11: "Add Sku number next to product in raffle?", from a mockup): Target's win emails carry none (all
  their links are tracking links), so beside each product's name (a row's in By date; in By product beside its header's heading, never
  inside it, so the heading's name is the product's alone) is the SKU typed for it, else the Interests list's Target product with the
  same name (`raffleNameKey`: as shown, folded, punctuation as spaces; never for a name the email cut short, `raffleSkuFor`,
  `raffleSkuLookup` with the cached list read once), as **SKU 1010892074** (`.rf-sku`, a button that copies it: "Copied SKU …") with
  **Change** beside it (`.rf-sku-edit`, in `.rf-skuw`, whose chip shrinks with an ellipsis on a phone; beside the name, or under it at
  its left edge when the name wraps: `.rf-title` is a wrapping flex row), else **Add SKU** (`.rf-addsku`; none for a win whose email
  named no product). Add SKU and Change open `raffleSkuEdit` (a `promptDialog`, which takes `max` now): a SKU (`RAFFLE_SKU_RE`, the
  Interests rule) or a Target link's (`raffleSkuRead`: its `?preselect=`, the variation picked, else its `/A-<digits>`; a bare
  `A-123456` as its digits), kept in the synced setting `raffleSkus` ({product key: {sku, at}}, merged entry by entry in `syncMerge`;
  "" takes one off and stays, so a merge doesn't bring it back; 300 products at most), so every win of the product shows it on every
  device. One typed wins over the list's: Change on the list's SKU starts with it and says a SKU typed there shows instead (saved unchanged, it pins nothing, so the list's corrections still show), and taking
  a typed one off brings the list's back ("Took off the SKU you typed for X: your Interests list's N shows again"). The search finds a
  SKU (`raffleRows`' `skuOf`), Target Raffle asks for the Interests list as Submit does (`refreshInterests`, at most every 10
  minutes), and a new list draws it again (`interestsApply`).
- **Raffle purchases reach no buyer** (the owner, 2026-12-11, asked whether a raffle bought on an account they gave a buyer should
  reach that buyer: "For raffles, don't send invoice or wins to any buyers. That will be a separate process."). In the pure block:
  - **Which order:** a win's purchase is the first Target order (`raffleTargetOrder`: an order number, Target or a store typed as
    Target) of its product on the account that won (`sentTo`, else its inbox, lower case, exact: a +tag or a dot version is another
    account) that fits it (`raffleOrderFits`), whose item is the win's product (`raffleNameKey` equal, or both 60 characters or more
    with one starting with the other, as an order's item keeps 120).
    - **When:** its email sent between the win and its end, its deadline or with none the two days it's open, 10 minutes' slack
      each way for two servers' clocks (`RAFFLE_MAIL_SLACK`), where FAFO kept that time (`o.mailAt`, a new order field: the time of
      the email it was added from, `emailsToRows`; `repairFromConfirmations` lowers it to an earlier email's, and gives one with none
      its confirmation's, never a later email's: a refund or update about an order from before 1.9.168 would read as bought then, the
      third review). A checkout after the deadline is never a drawing purchase (the second review of 1.9.168: one up to 38 hours after
      went to no buyer and wasn't billed). With no email time (an order from before 1.9.168, or a 1.9.167 desktop's, or pasted):
      dated from the win's day to its end's and not added to FAFO before the win came (`createdAt`), the days in Central time
      (`raffleCtDay`, the same on every device: each device's own days had two in different zones move a mark back and forth). Known
      gap: such an order's `at` is the day where it was added, so for an owner outside Central a purchase within an hour or two of
      Central midnight (a win just after it, a deadline just before it) can fall outside (the fourth review; only orders with no email
      time, which 1.9.168 desktops no longer add).
    - **One per win** (`raffleOrderIndex`): an account's own v1 wins clustered by when they came, each email joining a win it can
      be part of (`raffleNameMatch`: its name, cut or not; a time before that win's end; a deadline read only when both read one and
      they differ makes another drawing), else starting one, so a reminder with no deadline, or two emails either side of
      `raffleSame`'s two-day bucket, are one win, and the whole name replaces a cut one once an email has it. A name the email cut short
      marks an order whose name starts with it, from 12 letters (`RAFFLE_CUT_MIN`), and only when the orders that fit it are all one
      product: "Scarlet & Violet—Prismatic…" starts every product of that set, so it never guesses between two (the third review),
      but an order already marked for it stays its purchase when another product of the set comes in later (the fourth review: the
      later order took the mark off the purchase, and its alert went). A win whose email named no product marks nothing. Wins whose
      emails named the product in full pick before cut ones, so two wins on one account, one cut, each get their own purchase (the
      fifth review). Known gap: a cut name can't tell its purchase from another product of the set bought on that account in its
      window; the outcome follows the order they came in (the purchase first: marked; the other product first, or both in one email
      sync: the other marked or neither, and the purchase goes). A cut name is the fallback for an email without its "complete your
      purchase for …" line.
    - **Deterministic** (`raffleOrderMarks`, the second review: marks were final, and depended on the order emails came in): each
      win, the full names first, then the first won first, takes the first fitting order (by `raffleOrderWhen`: the email's time, else `createdAt`, else noon of
      its day) that no earlier win took, among orders not marked for a win no longer here (tidied away: they keep their mark) and not
      `raffleNot`. That order is its purchase whatever the marks say now (but for a cut name's ambiguity, above): the mark moves to an
      earlier order that came in late and the later one is let go, every device marks the same, and a mark that isn't a win's key, or
      on a `raffleNot` order, goes.
  - **Never one that already went to a buyer** (`raffleOrderSent`: its order alert, `buyerTold`; Send to buyer, `shareTold.id`, or a
    bill it asked for whose answer was lost, `shareBill.asked`; a buyer's checkout report, `billTold.placed`): it takes up its win
    but isn't marked, keeps whatever mark it has, and goes on as any order (the review of 1.9.168: marking it then would only freeze
    the buyer's copy, its tracking and notices, and keep its invoice line).
  - **Kept:** `raffleMarkOrders` writes the win's key on the order (`o.raffle`, synced, so a preorder's later steps after the win is
    tidied away stay its purchase's), run before order alerts (`reportOrderAlerts`), Send to buyer (`shareRun`, `openSendToBuyer`)
    and the buyer's checkout reports (`reportCheckouts`), and after a check adds wins (`raffleApply`).
  - **Held until its mailbox's check** (`raffleHeld`; the reviews of 1.9.168: a purchase that came in the same email sync as its win
    went out before the check found the win, from another device too). Not marked, not sent, not the seller's, it gets no alert, Send
    to buyer (but one picked by hand) or checkout report until a full check of its mailbox that started after it came lets it go:
    - **`o.rwait`** (a new order field, synced): a desktop 16 that adds a Target order from a mailbox it checks (an email sync, or
      the own server's orders when they name their inbox: `raffleWaitNew`, before it's saved, so it syncs with the order; a pasted
      order has no inbox or account, so it's never held, nor ever a win's purchase) notes when, and every device holds it.
      A full check (every folder read: one that left Spam or Trash unread lets nothing go, as the win can be there) marks its
      purchases, then writes `o.rck` (synced: when) on the Target orders it covered (`raffleChecked(box, started)`), and what waited
      goes at once (`reportOrderAlerts`, `shareSoon`, `reportCheckoutsSoon`).
    - **On that desktop** it goes anyway at the end of a check of its mailbox that reached the mailbox (it signed in, or the mailbox
      or its server refused it: `deskTells`, never one offline or cut off by the network; `RAFFLE_TOLD`, by mailbox) once FAFO has run
      there 2 hours (`RAFFLE_HOLD_MS`) since it first held it, and what that lets go goes at once (the reports, from the check's end).
      FAFO's running time is `RAFFLE_AWAKE`, in memory: `raffleAwake` adds the time between calls, at most 3 minutes
      (`RAFFLE_AWAKE_STEP`), as `raffleTick` calls it every 30 seconds, so a sleep, a lock or FAFO closed doesn't count; `RAFFLE_HELD`
      notes when each order was first held; all start over at a lock. By the clock it goes there only at the end of such a check that
      ended 24 hours or more after it came in (`RAFFLE_TOLD` keeps when, too), so a check from before a weekend away counts for
      nothing and short sessions can't hold it for good (the fifth review: sessions under 2 hours, with a mailbox whose checks always
      leave Spam unread, held it forever); and after 24 hours of running, whatever (a check that never ends). By the clock alone, one
      failed check after a night's sleep let a purchase go (the third review); a release with no check able to run, or with every
      check offline, did too (the fourth).
    - `raffleRecheck` (from `raffleTick`) checks the mailbox of an order held there again 15 minutes after its last check ended
      (`RAFFLE_RECHECK_MS`; at once after a lock, which forgets when, so an Auto-off inbox's orders aren't held a day), through the
      copy of the mailbox whose last sync worked (`cleanMailboxes`). A held mailbox's check runs even while sync can't merge (a window
      open: `raffleMayCheck`, `raffleBoxHeld`), ahead of other mailboxes queued, which wait for a round (`raffleNextQ`), as its writes
      merge entry by entry later. A mailbox queued while it had none held gets its check once it has: from the email sync that adds
      the order (`raffleAfterSync` runs the queue when its mailbox is queued already) or from the recheck (the fifth review: nothing
      ran the queue for it).
    - **Elsewhere** (a device that can't check that mailbox) it's held until `rck`, 24 hours at most by the clock
      (`RAFFLE_HOLD_MAX_MS`: a desktop that never came back).
    - **With no `rwait`** (added by a page before this, typed or pasted elsewhere): as before, 2 hours from when it was added, while
      a desktop 16 checks its mailbox (its shared stamp in `raffleChecked` from the last 6 hours, or this desktop with its password).
    - **Checks:** an email sync that added orders checks its mailbox then (`raffleAfterSync(ib, true)`: past the 5-minute wait, and
      queued behind a check under way or Check inboxes, which runs the queue when it ends; the own server's orders queue one too,
      `raffleOrdersAdded`). Check inboxes takes out of the queue what its own check of a mailbox covers as it starts.
      `reportOrderAlerts` called while a run is out runs again when that run ends (`OALERT.again`), so a release is never dropped.
  - **Then:** no order alert, step, tracking or invoice line for it; Send to buyer never sends it, by hand, by a remembered address
    or billed (`sharePlan`), and so its emails aren't forwarded (only orders sent to a buyer are); a buyer's FAFO doesn't report it as
    their checkout (its own wins). Its cancel goes nowhere either: it never went.
  - **Send to buyer asks** when an order picked is one (`openSendToBuyer`, a `confirmDialog`): "This is a Target drawing win's
    purchase" ("N of these are Target drawing wins' purchases"), saying FAFO keeps it from buyers and that a regular checkout of the
    same product can be sent anyway.
    - The question names the orders it's about ("#912000000000101 (Sample Booster Bundle)", three at most, then "and N more"), and
      its confirm takes a press only after 600 ms, with the cursor on the other button (`confirmDialog`'s `hold`), looking held
      (`aria-disabled`) until then, so a press it drops doesn't read as one that didn't register.
    - **It's a regular checkout: send it** opens the window (`sendToBuyerWindow`) and changes nothing until Send is pressed (the
      second review: Cancel left it unmarked, for a remembered address to send): Send takes the mark off for good (`o.raffleNot`, a new
      order field, synced, which `raffleOrderMarks` never marks again) as the orders go. When that makes another picked order the
      win's purchase (a dry run of `raffleOrderMarks` with those unmarked), FAFO asks about that one too, before the window, as
      another question, named by its order: "#912000000000102 is the win's purchase now" ("#… and N more are wins' purchases now"),
      "#…: with the order you said is a regular checkout (the 2 orders you said are regular checkouts) sent as such, this is now the
      purchase of that win.", then the same words, its confirm held 1 second (the third review: an identical second question was
      answered unread by a second Enter or click; the fourth: from the third on, they looked the same again).
    - **Don't send** (with other orders, **Send the others only**, whose window says "N Target drawing win's purchase(s) you picked
      isn't/aren't sent: Target Raffle stays apart from buyers.") leaves it.
    - A double click on the dialog's button presses nothing in the window that opens under it (`raffleEatDbl`: a second click within
      400 ms is dropped). A picked order that turns out to be a drawing purchase as it sends (a check meanwhile) isn't sent, isn't
      counted as on the buyer's Dashboard (`shareRun`'s `raffled`), and the toast says the approved sentence above for it (with the
      forwarding address taken off other buyers, when Send took it off them, as every other toast of Send does).
    - Not changed (known): a new Target order still waiting for its mailbox's check is sent by hand with no question (only marked
      orders are asked about); once it went, the check can't mark it.
    - The Dashboard row of an order picked for a buyer before it was marked and not sent yet (`shareTo` without `shareTold`, as a
      page before 1.9.168 left it) says "Not sent to …" with why; one that went before it was marked says "Sent to …" and goes on.
  - Orders and alerts that went before 1.9.168, and from the owner's devices still on 1.9.167, aren't taken back: the Billing page's
    Waive does that.
- **Tests:** `raffle.test.mjs`:
  - In node: the rows with the pickers, a win with no product's key, `raffleSellerKeys`, `raffleSkuRead` with its link forms, and the
    purchase (`raffleOrderIndex`, `raffleOrderFits`, `raffleOrderMarks`, `raffleOrderSent`: the first order after the win, one per win,
    never after the deadline or one sent or unmarked; a reminder or two emails across the bucket's edge one win, another drawing
    another; cut names from 12 letters, never a guess between two products, and one already marked kept; two wins on one account, one
    cut, each with its own purchase in every order they come in; marks that move, the same
    result in any order and from
    wrong marks, and in Los Angeles' time zone as in Chicago's, in a second node process).
  - In the web version: the sections, the pickers (A Target drawing too), the keyboard, the seller's wins hidden and deleted, with sync
    on only once caught up and again after an older device syncs one in, with no round while a window is open, and no GET /raffles,
    from the web or a buyer's desktop; the owner's results from 1.9.167 rewritten as kept, once; letters typed in a picker; a header's
    name selected; a win's notification clicked over picks, a search and minimized sections; the new words' contrast in all five
    themes; phones; expired wins off the list, counts, pickers, search and sidebar as the clock passes their deadline, a win with no
    deadline's "listed until" from its later email, the tick after the sidebar counted it, the focus moving to the next row, and
    announced nowhere; SKUs from the Interests list (asked for as the tab draws) and typed, copied, changed (the list's too, and saved
    unchanged, which pins nothing), taken off, searched and merged; an order a desktop waits on (`rwait`) held there until its check,
    24 hours at most, and a remembered address's share once it goes.
  - On the owner's desktop: the purchase marked and its steps and cancel never sent while the order before the win, a second order
    and one sent before go; a purchase in the same email sync as its win held until the check and the other new order sent after it;
    Send to buyer's answers (the orders named, the confirm held and looking it, and not once the hold ends), Cancel after a regular checkout, the follow-up
    question about the next order (its title naming it, its confirm held), a double click's second click and a press 700 ms on, made
    in the page on its own confirm so neither lands elsewhere or late, three orders of one win (the third question's title not the
    second's), and the toast for a purchase found as it sends; and the hold: an email sync that brings the purchase (`mailAt`, `rwait`, the check at once), a later
    email then its confirmation, an order from before 1.9.168 given no time by a refund email, a lock with the check out and 26 hours
    away (held: no wall-clock limit lets it go there before a check; then the mailbox checked again by the tick, with no email sync), a check that left Spam unread, a sleep of 3 hours not
    counted and 2 hours of FAFO running counted (the mailbox checked again every 15 minutes meanwhile), the check failing after a
    sleep of 8 hours, 2.5 hours with the check hanging (nothing let go until it ends), 2.5 hours of checks failing on the network,
    the recheck through the copy that works, a sync during Check inboxes, a release while another alert run is out, checks that
    always leave Spam unread (let go at the first check 24 hours on, after a 25-hour lock, never by one from before a 26-hour sleep),
    and with sync on and a window holding a newer copy back, the held mailbox checked anyway (ahead of another queued mailbox, and
    when it was queued with none held: from the next email sync and from the tick) (with order alerts off meanwhile in Send to
    buyer's tests, as the unlock's 20-second run would alert their orders).
  - Also `send-to-buyer.test.mjs` (`sharePlan` and `forwardPlan` with `o.raffle`: none sent, its cancel neither, one sent before goes
    on; one picked by hand counted as not sent; guarded by `raffleOrderMarks`, never by the line it tests), `billing.test.mjs` (a buyer's
    own purchase not reported as a checkout, its cancel neither, one reported before goes on, one a desktop waits on reported once its
    check lets it go), and the worker's `e2e.mjs` (a passed id still in `raffle_wins` answered unknown and never posted).
    `alert-tracking.test.mjs`, `billing.test.mjs` and `send-to-buyer.test.mjs` stub `raffleMarkOrders`, `raffleHeld` and
    `raffleOrderSent` where they run the page's code outside it.
- Settings gain `raffleMin` (this device only) and `raffleSkus` (synced), and orders `raffle`, `raffleNot`, `rck`, `rwait` and
  `mailAt` (synced), which 1.9.112 syncs as they are.

From 1.9.169 FAFO says Costco's slots reach the seller's channel as **Stellar and Hayha** files (the owner, 2026-12-12: the
license worker posts a Stellar AIO profile list in Costco's AYCD list's place, the worker section above; shown mockups of the
message and these words, "ship it"). Only words change: `sellerFilesShort`, by the stores the vault's profiles are on (not the batch), says "Stellar and Hayha
files" when they're all on Costco and "AYCD and Shikari files (Stellar and Hayha for Costco)" beside other stores (Submit's
panel, Send somewhere else), `sellerFilesLong`, by the batch's stores, "a Stellar profile list and a Hayha file for Costco" or "…for each store (for Costco, a Stellar profile list
and a Hayha file in their place)" (Submit's window), and the owner's Settings text on what the channel gets the same. The page
still sends Costco's AYCD list (`kind:"aycd"`), whose name on card, card type and Only one checkout the worker's Stellar and
Hayha files take; pages before 1.9.169 say AYCD until they update, while the worker sends them Stellar too.
`target-inbox.test.mjs` reads either wording (`CO_JSON`, by the page's "Stellar and Hayha files"). Nothing gains a field.

From 1.9.170 Submit's window shows the Discord name the slots go under (the owner, 2026-12-12: "with any submission, the name
should be the same as the discord name"; the worker section above): `refreshSlotAllow` keeps `/slots/limit`'s `discord` in
`S.settings.slotAllow.discord` (per device, in its change signature) with `dh`, a `syncHash` of the key it came from, and while the slots go to the seller's channel with a
license key already kept (`viaCSV`, not `askLic`) the window shows "Sent as @name / Your Discord name, so your seller knows
whose slots these are. Your files are named after it too." (`#ss-as`, which holds `#ss-err`) where the Your name box was,
only while `dh` is the key's now (`sellerLic()`): a key changed since, before its own answer, gets the box (the review of 1.9.170). Send
still sends `S.submitName` (or the Discord name when none is kept) as `name`, as older FAFOs' matching needs, and saves it as
before. With no `discord` (a key made by hand, or a worker before 2026-12-12) the box is as before. `target-inbox.test.mjs`
checks both (its pretend worker's `W.discord`). Nothing gains a field (`slotAllow` is a per-device setting).

Also from 1.9.170 **Import reads Stellar and Hayha files** (the owner, 2026-12-12: "Please teach FAFO to read Stellar and Hayha
file", once Costco's batches came as `-costco-profile-stellar.json` and `-costco-profile-hayha.Hayha` with no AYCD list; shown a
mockup of the Import window, "Yes build the import change like mock up then ship it"):
- **Import profiles** (`jsonToFlat`): a list whose every row is Stellar's (`isStellarRow`: a `payment` object with
  `profileName`, `billingAsShipping` or `payment.cardNumber`, or `profileName` with `billingAsShipping` or
  `oneCheckoutPerProfile`, so a profile saved with no card counts) reads with `stellarToFlat`, and one whose every row is
  Hayha's (`isHayhaRow`: a `cardInfo` object, or `sameAsBilling` with `groupId`) with `hayhaToFlat` (null rows passed over, as AYCD's; a list mixing them, or AYCD's, reads
  as before). `botAddr` reads either's address (`address`, `address2`, `zipcode` or `zipCode`, Hayha's state as `{shortCode,
  name}` or a string), and `planImport`'s `readAddr` turns a written-out country or state into its code. The profile's name, email,
  phone, billing (or billing to its shipping address: `billingAsShipping`, `sameAsBilling`), Only one checkout
  (`oneCheckoutPerProfile`, `oneCheckout`) and card (name on card, number, month, year, CVV) come in; neither file names a store
  or a group (Hayha's `groupId` is an id with no name), and a RedCard is Visa in both, so it comes in as a plain card. Profiles
  the file names no store for go on the store picked, and a waiting store login links by email (`linkByEmail`) as for any
  import. The window says "CSV (Google Sheets export), AYCD, Stellar or Hayha files, a FAFO or Orbit export, or codes people sent
  you.", ".csv, .json and .Hayha (AYCD, Stellar, Hayha, FAFO or Orbit), or .txt codes people sent you" (its file picker takes
  `.Hayha`), the paste box "PVSUB1.…, AYCD, Stellar or Hayha JSON, or CSV with a header row", the summary "from Stellar file" or
  "from Hayha file", and JSON it can't read "Expected AYCD, Stellar or Hayha profiles, or a FAFO export."
- **Import accounts** (`parseAccountLines`) reads Costco's logins lines, `email:::password:::imap email:::app password`, and
  `email:::password::::::` for one with no inbox, from both ends (the app password after the last `:::`, the inbox before it, the
  email before the first), so a password with a colon or `:::` stays whole; only for a line whose part before its first `:::` is
  an email, so a CSV line with `:::` in its password reads as before. With four fields, an inbox without its app password, an
  app password without its inbox or an inbox that isn't an email is a line that can't be read; with fewer, the line goes on to
  the older forms (`a@b.com:::pw:in@x.com:app`, a password starting with `::`, reads as 1.9.169 read it). Its placeholder adds
  "email:::password:::imapemail:::apppassword (Costco's logins file)".
- **Tests:** `import-bots.test.mjs` (in CI after Target Raffle's; it fails if the newest page has no `stellarToFlat`) runs the
  page in Chromium: the page's own StellarAIO and HayhaAIO 2.0 exports and the worker's `stellarFromCsv` and `hayhaFromCsv`
  (with and without the page's AYCD list) read back as the same profiles, addresses and cards on the store picked; AYCD and FAFO
  files as before; the window's words, a `.Hayha` file with a byte order mark, a Stellar `.json` file and pasted text, Costco
  picked and linked to store logins; and Costco's logins lines, parsed and saved with their inboxes and linked by email.
- Nothing gains a field.

From 1.9.171 the owner's FAFO keeps a **master list** of every buyer's approved Costco slots that are still out and posts it to
the channel (the owner, 2026-12-12; the worker section above has its side). Built only in the owner's FAFO, Costco only for now
(Target once the owner has seen it).
- **Settings → Master list** (`masterSectionHTML`, `#s-master`, in the owner's Settings with a license key): it needs this vault's
  collecting key (`S.share`) confirmed on the worker. Turn on makes one (`setupCollecting`) and sends it (`masterOfferKey`, `POST
  /submit/key`); the owner confirms its key ID in Discord. On, it says when it last posted and how much, when the next post goes,
  the buyers it's still waiting on (From before the master list), and has Post now and Turn off.
- **Posting** (`scheduleMaster` from `startApp`; `masterRefresh` every minute): once `changedAt` is past `postedUpTo` and 5
  minutes old by the worker's clock (`MASTER_QUIET_MS`, `st.now`), `masterPostNow` fetches the feed, opens each item
  (`openSubmissionAny`; one that isn't what it says, `kind`, counts as unread), and `masterBuild` makes the files: only Costco
  groups (`masterCostco`), at most a buyer's Costco slot limit from before (`max`), each slot by buyer and profile name, the
  newest kept, the copy a pull names left out (`masterHash` and its batch: a batch item's id, a backfill row's `bats`; a pull
  with no batch by time), at most `max` from before counted after pulls and repeats, each buyer under one name (their newest
  batch's), sorted by buyer, then when it came; profiles named "<buyer> - <profile>" (Discord name without
  the @), as `toStellar` and `toHayha` write them from the slots CSV and the page's AYCD list (`masterFlat`, which reads them as the
  worker's `stellarFromCsv` and `hayhaFromCsv` do), in one Hayha group; Hayha's logins as sent, a line per profile (a slot with
  no store login `<email>:::::::::`, and `<email>;` in the account list, so both line up with the profiles); Stellar's account list (`email;password`)
  and IMAP list (`host;email;password;name;status`, each inbox once, its server by `PROVIDERS` as `host:993`, a Gmail app password
  in fours, status Ready; an inbox on a server FAFO doesn't know is left out and counted), semicolons with a cell quoted for `; "`,
  a line break or a space at either end (`masterCell`), CRLF and nothing at the end. Items it can't open are counted.
- **The changes** (the owner, 2026-12-13, above): `masterBuild` also gives each slot's record (`rows`: `i`, a `syncHash` of the
  buyer and the profile's name; `c`, one of its Stellar profile, its name as the bots have it included, and its logins line; `h`,
  `bt` and `at`, how a pull names its copy, as `masterBuild` drops one; the buyer, the profile as the bots name it and its
  account). `masterChanges(rows, prev, pulls)` compares them with the last list's record (`masterPrev`, the feed's `snap` opened
  with this vault's keys; one that can't be opened, or isn't `kind:"master-snap"`, counts as none, `bad`), its rows and the ones
  it held: Pulled, a slot of the last list that isn't in this one and that a pull names (`masterPulledFn`), or that's in this one
  changed (its old self); New, this one's not in the last or changed, so a slot sent again with changes, or renamed (a buyer's
  name changed), is under both, each by buyer then profile. A slot that left without a pull (its buyer's FAFO not opened for 14
  days, an item this key can't open, over the buyer's Costco slot limit, a batch over a year old) isn't Pulled: the record keeps
  it (`held`: 400 days from its batch, the newest 3000, `MASTER_HOLD_MS`, `MASTER_HOLD_MAX`) so it isn't New when it comes back, and it's said once, as "left" (NOT IN THIS LIST, NOT PULLED · leave these in
  your bots for now, `MASTER_LEFT_WHY`); pulled later, it's Pulled then. `masterChangesText` writes the file: "Master list
  changes · <when> (since <the last list>)", "No list before this one to compare with…" (or that its record couldn't be
  opened), then "PULLED · take these out of your bots (N)" and "NEW · add these to your bots (N)" with "<buyer> · <buyer> -
  <profile> · <account email>" lines ("None" when empty), or "Nothing to take out or add since the last list.", then the left
  ones, CRLF. Each post sends the record (`kind:"master-snap"`: rows, held, its changes, sealed for this key; past 1.9 MB the oldest held go
  first, then the changes, marked `compact`, so Settings says they weren't kept, then the record), `pub` and the counts. Hayha's ids come from each profile's record (`masterUuid`, FNV-1a: `profile|i|c`, one `groupId`
  for the owner's key), so a list built again has the same file, and a profile keeps its id while it doesn't change.
- **Settings shows the list's files** (the owner: "Create a category for each bot, stellar and Hayha for now and put the list
  under each of the category. Allow the category to be minimize to avoid clutter"; shown a mockup, "yes build it as shown"):
  under the status, `masterFilesHTML`: The last list's files (as posted, when) or The list's files (as it is now, not posted
  yet), Minimize all or Maximize all, then **Stellar** (its profiles, accounts and IMAP files) and **Hayha** (profiles and
  logins), each a button (`master-fold`, `aria-expanded`, "3 files · N profiles", "· minimized") over its files (`.mst-file`:
  name, what it is, its size, Copy and Download, `master-copy`, `master-dl`), then **Changes since the last list** with Copy
  and Download, Pulled and New as pills (and the left ones in amber) and a row per slot (50 shown, "And N more in the file").
  What's minimized is this device's (`masterMin` in `LOCAL_SETTINGS`); `masterPaint` keeps the keyboard's focus on the button it
  was on. The files are what this FAFO posted (`MASTER.view`, kept until the status catches up with that post), else built
  again from the feed (`masterViewSoon` whenever the section is drawn and from each refresh, `masterView`, by `masterViewKey`:
  once per change, its `postedAt` included, so another device's post that finishes shows; and a minute after one that couldn't be
  built, `MASTER_VIEW_RETRY_MS`): with nothing changed since the last post that went (the status and the feed's `changedAt`), the
  list as posted with that post's changes when its slots are the record's (`masterSame`), only for a post since the list began
  again (`postedAt` from `since` on); with no record at all and as many slots as that post had, "FAFO has no
  record of the list before this one…" (`norec`: another device's list too big for one, or the list posted before this);
  otherwise (changes since, or slots that changed with no event, such as a buyer's slot limit) the list now against the record.
  A build a post overtook (`MASTER.gen`) is dropped, and Turn off and on drop the files shown. Locked while a post is out, it
  keeps nothing and says nothing. Its own post's files stay for the status that caught up with it, not for another device's
  post after it (a new `postedAt`). Only in memory: locking forgets them.
- **A buyer's FAFO** (`masterBackfill`, 15 seconds after unlock, then every 10 minutes, only from a copy that has caught up):
  its Costco slots at Success (`subState` "ok") whose batch the list doesn't have (`have`), as Submit's files make them
  (`slotsFiles`; each group's logins by position), with the batch each went out in (`bats`), sealed for the owner's key
  (`sealSubmission`), under the vault's id (with sync on, from the online copy's `vid`, which its devices share; else this
  device's own for its license, `masterDeviceVid`: `orbit-master-vid` in localStorage, in memory when blocked, cleared by
  Erase vault; never synced or in a backup, and a desktop vault with sync off has no `_local`), sent only
  when they change (`sig`, a `syncHash`), an empty list once none are left; its Submit page then says the seller keeps a master
  list (`masterNoteHTML`).
- **Pulls** send the batch each slot went out in (each slot's `batch`, from `subs[].batch`, kept on the queued pull as `sb`:
  `x.batch` stays the request's own retry id) and the name it went out under when it was renamed since (`sent`, from
  `subs[].pn`, which Submit writes; a slot an older FAFO sent gets its profile's name then, `masterNoteNames`).
- **Tests:** `master-list.test.mjs` (in CI after Import's) runs the page in Chromium against a pretend worker: the Settings states,
  the five files (Stellar exactly as the worker's `stellarFromCsv`, Hayha as `hayhaFromCsv`), pulled and repeated slots, a slot
  with no login keeping its line, Costco only, `kind`, `max`, one name per buyer, pulls by batch (late, a backfill's) and by time, the
  lists' quoting, the post once quiet, Post now and its answers, off and on, a buyer's backfill (its `v` and `bats`) and note,
  a renamed slot's pull, two pulls from one batch (two requests, each slot's batch), and an older FAFO's slot's name noted; and
  the changes (the first list, nothing changed, a pull, a slot sent again with changes, a new one, slots that left without a
  pull held and said once and not new when back, a renamed buyer, the record only with a post that went, holding no card number
  or password), Hayha's ids the same when built again, and Settings' files (by bot, minimized one at a time and all at once with
  the focus kept, kept across a refresh and only on this device, Copy and Download exactly as posted, built again as posted and
  as it is now, a record for another key, built when Settings opens, tried again a minute after a failure, posted with no record,
  a build a post overtakes, a phone at 375 px, forgotten at lock).
- `subs` entries gain `pn`, which 1.9.112 syncs as it is; settings gain `masterMin` (this device only); `MASTER` and `MASTERB` are
  in memory.

From 1.9.172 Settings has **Convert bot files**, and **Generate is a tab of Profiles** (the owner, 2026-12-13, with an export from
Hidden AIO, Refract, Shikari, StellarAIO and Valor and a screenshot of the sidebar's Generate: "learn all these bot format. 1 -
create a format converter from one bot to another. for now put it in Settings 2 - move "generate" into Profiles, put it somewhere
up there"; shown mockups of both, "yes build both as shown"). The owner's files hold a real person's details: never in this repo.
- **What the files showed:** checked outside the repo, each of the five reads as the same profile (Shikari has no name on card)
  and FAFO writes each back byte for byte (random ids and times aside), so 1.9.131's, 1.9.132's and 1.9.150's writers were already
  right; FAFO only couldn't read Valor, Refract or Shikari, and took Hidden's for AYCD's.
- **New readers** (beside `stellarToFlat`): `valorToFlat` (an object keyed by ids, or a list; `isValorRow` by what only Valor
  writes, its card's `expiration` or its shipping's `addressLine1`, as FAFO's own export also has `card` and
  `billingSameAsShipping`; null entries passed over; its card number in fours, its expiry MM/YY, its state written out) and `refractToFlat` (`isRefractRow`:
  `payment.num` or `oneTimeUse`; billing to the shipping address has no address, `sameAsShipping`; the phone on the address).
  `jsonToFlat` names them "Valor file" and "Refract file"; `csvToFlat` names a CSV with exactly Shikari's columns (`SLOT_COLS`)
  "Shikari CSV" and AYCD's Google Sheet's (`GSHEET_COLS`) "Google Sheet CSV" (they were "FAFO CSV" and "CSV"), and reads Only one
  checkout and the size from columns named so (counted as used, not under Import's Columns not used). `aycdToFlat` keeps `onlyCheckoutOnce` and FAFO's AYCD `size`. So Import profiles
  reads all of them too, and its window names them ("CSV (Google Sheets or Shikari), AYCD, Hidden, Stellar, Hayha, Valor or
  Refract files…", ".csv, .json and .Hayha (AYCD, Hidden, Stellar, Hayha, Valor, Refract, Shikari, FAFO or Orbit)…", "Expected
  AYCD, Stellar, Hayha, Valor or Refract profiles, or a FAFO export.").
- **Normalized as Import does:** `importAddr` and `importCard` (planImport's `readAddr` and `readCard`, now top level: country and
  state codes, the card's digits, a 4-digit year, a 2-digit month), then `addrOut` and `cardOut`, as `flatProfile` gives Export
  profiles (`convNorm`), so a converted file is byte for byte what FAFO's export of those profiles writes, but what the source
  has no place for: the phone as typed (AYCD and FAFO CSV keep it; the others write digits), Only one checkout (none in Shikari
  or FAFO CSV), the name on card (none in Shikari: the billing name), groups, sizes and store logins.
- **The section** (`convSectionHTML`, `#s-convert`, after Backups, with "Convert bot files" in Settings' menu): a file box (drop,
  click, Enter or Space; `#cv-file` takes .json, .csv, .txt and .Hayha; 20 MB at most, read by `readTextFile`), then "Read as
  **StellarAIO** · 4 profiles: Sam T1, Alex T1, Casey C1 and 1 more" with Choose another file and Clear, or why it couldn't be read
  (`convRead`: empty, not JSON, a code someone sent, no address or card columns, no profiles); Paste text instead (a window with a
  box); Convert to, a box per format of Export profiles but FAFO backup (JSON), the file's own greyed as "this file's format" (AYCD's
  layout is AYCD with FAFO's `size` or `profileGroup`, Hidden AIO with `notes`, else neither is greyed: "Hidden AIO or AYCD"); the
  note (`convNote`: "2 files: HayhaAIO 2.0 and Valor. They hold full card numbers and CVVs…", then `exportNotes`' Valor, Stellar and
  Excel lines); Copy (one format only) and Download or "Download N files", each `converted-<date>-…` (Export's names), one after
  another as Export profiles saves them. `paintConv` draws only the section again, keeping the keyboard's focus. The file
  picker (`convChoose`) sets the input's own `onchange` first, as Settings can draw itself again while the picker is open (a sync
  round), and a replaced input's event never reaches the document. What was read
  (`CONV`, with full card numbers) and the picks (`CONV_PICKS`) are in memory only, and `lock()` drops them.
- **Generate** (still premium only, `canGenerate`): not in the sidebar or the phone's tabs any more; Profiles and Generate are tabs at
  the top of both pages (`profTabsHTML`, `.ptabs`, with their counts; none without premium), and the sidebar's and phone's Profiles
  are marked current while Generate shows. A premium answer that changes redraws Profiles too (`premiumApply`), so the tabs come
  and go with it. The mockup's "Generate is for premium buyers only, as now" isn't on the page (buyers
  would read it).
- **Tests:** `convert.test.mjs` (in CI after the master list's; it fails if the newest page has no `convRead`) runs the page in
  Chromium: every format Export profiles writes read back as itself and written as every other byte for byte but for what the source
  can't hold, one profile in each bot's own layout (sample data, as the owner's files are laid out) read and written back as itself,
  FAFO's JSON not taken for Valor, AYCD and Hidden told apart, the errors, the section (the file box, Read as, greyed source, picks,
  note, Copy, Download 2 files' names and text, another file, Paste, a file it can't read, Clear and the focus, a lock, a phone), and
  the Generate tabs with and without premium (and premium changing while Profiles shows), a file picked while Settings redraws,
  Valor's layout and its null entries, and the used columns. `import-bots.test.mjs` reads either wording of Import's window, and
  `raffle.test.mjs` finds Target Raffle after Backups with Convert bot files between them.
- Nothing gains a field.

From 1.9.173 the owner's FAFO keeps **a master list per store**: Target's and Pokémon Center's beside Costco's (the owner,
2026-12-14; the worker section above). Costco's files, words and tests are as they were.
- **The lists** (`MASTER_LISTS`, `masterList`, `masterPs`: each store's view, last result and errors; `MASTER.view` and the rest
  stay Costco's through accessors): Costco's Stellar and Hayha; Target's **Stellar** (profiles, `master-target-accounts-stellar.csv`
  and `-imap-stellar.csv`) and **Valor** (`-profile-valor.json`); Pokémon Center's Stellar and Valor profiles; each with its
  changes file (`master-<store>-changes.txt`, headed "Target master list changes").
- **`masterBuild(feed, store)`** takes that store's groups (`masterStoreKey`), its pulls by `masterHash(bid, name, store)`, a
  backfill's limit there (`maxs`), and gives a slot on Use Assigned Account (its place in `asg`) the account it has now
  (`feed.assigned`, by buyer and profile), else the one it went out with. Stellar's profiles as `toStellar` writes them (the
  worker's `stellarFromCsv`), Valor's as `toValor` with ids from each profile's record (`masterUuid("valor|…")`), Target's account
  list (a line per profile: its store login, or the account it has now) and IMAP list (each inbox once from the groups' `imap`,
  a Gmail app password in fours). `masterPrev(feed, store)` uses only that store's record (`store` in it; none is Costco's).
- **Settings → Master list**: a switch (`.seg.mst-stores`, `master-store`, "Costco · N | Target · N | Pokémon Center · N",
  only when the worker keeps the stores' lists), then "Target's list: N approved slots from B buyers, posted …", when the next
  one posts, **Post Target's list now**, "Target's files" by bot (minimized as `target:stellar`… in `masterMin`) and "Changes
  since Target's last list". Each store posts on its own once its slots are quiet (`masterRefresh`: one that just failed goes
  after the others), `masterPostNow(force, store)` sends `store`, and its errors show under its own switch.
- **A buyer's FAFO** sends its approved Target and Pokémon Center slots from before too when the worker says `stores` (with each
  group's `asg` and `imap`, `stores` counts and each store's `sigs`; a slot left out only when its batch is in that store's
  `haveBy`; the batch each went out in and the name it went out under (`pns`: a slot renamed since gets the account given to
  that name, looked up by its first 80 characters as the worker keeps it) by store and name, as a Target and a Pokémon Center profile can share a name; and the
  signature takes in the counts, so a vault whose list is what its older FAFO sent still sends them once), and its Submit note
  says "the slots they've approved".
- **Target's IMAP list** has only the inboxes of slots still in the list: a group's line whose mailbox (`mailboxKey`) is a kept
  slot's email or store login, or none of the group's slots' (an inbox at another address) while one of them is kept.
- **Waiting:** Settings names the store's own (`waitingBy`; Costco's from `waiting` with a worker from before).
- **Tests:** `master-list.test.mjs` (Target's files against the worker's `stellarFromCsv`, Valor's, the account list with an
  assigned slot's account now, the IMAP list, pulls by store, Pokémon Center's limit, the switch, Post Target's list now, a store
  posting on its own, a worker from before, a buyer's backfill with its counts; still passes on 1.9.172).
- Nothing synced gains a field; `masterMin` (this device's) gains the stores' keys.

From 1.9.174 Settings → Convert bot files has a **Profiles / Accounts toggle**, and in Accounts mode it converts account
files (the owner, 2026-12-15, with a Costco StellarAIO account CSV, a HayhaAIO 2.0 account export and a Hidden AIO account
JSON: "Learn this costco account format, create a format converter similar to profile converter in setting"; their choices
via the toggle, and both FAFO logins and plain email:password among the formats). Only this section changes; the profile
converter (1.9.172) is as it was.
- **The toggle** (`CONV_MODE`, this tab only, a `.seg` `data-act="conv-mode"` at the top of `convSectionHTML`): Profiles (the
  1.9.172 converter) or Accounts. Switching clears the file read (`CONV = null`), since a profile file and an account file
  aren't the same thing. Picks are per mode (`CONV_PICKS` for profiles, `CONV_APICKS` for accounts; `cvPicks()`), and
  `convFormats()`, `convItems()`, `convFile2`, `convNote`, `convSectionHTML`, `convLoad`, `convDownload`, `convPaste` and the
  `cvfmt`/drop/paste handlers all branch on `CONV_AMODE()`.
- **The formats** (`ACCT_FORMATS`, in order): StellarAIO (`.csv`), HayhaAIO 2.0 (`.Hayha`), Hidden AIO (`.json`), FAFO logins
  (`.txt`, Costco's `email:::password:::imap email:::app password`) and email:password (`.txt`). Files are named
  `accounts-<date>-<fmt>.<ext>` (`convFile2` doesn't rename them, unlike the profile converter's `converted-`).
- **Readers** (`acctRead`), each normalizing to `{email, password, imapEmail, imapPassword, name, tfa, id, loggedIn,
  lastLogin, sessionExpired, site, raw}`:
  - **StellarAIO** CSV: a header line `email;password` (`;` or `,`; `;` is StellarAIO, `,` a plain CSV), then one account a
    line, split on the separator honouring `"` quotes (`splitSep`), so a password with a `;` or an email Stellar quoted for a
    trailing space reads whole. The email is trimmed.
  - **HayhaAIO 2.0**: a JSON list whose items have `username` and `password` and at least one has `site`, `cookies`, `status`
    or `imapUsername` (so a HayhaAIO *profile* list, whose items have `shipping`/`cardInfo`, isn't read as accounts). Keeps
    `imapUsername`/`imapPassword` and the whole item as `raw.hayha`.
  - **Hidden AIO**: a top-level object of groups, each with an `accounts` array; every group's accounts are read, keeping
    `name`, `twoFactorKey` (`tfa`), `isLoggedIn`, `lastLogin`, `sessionExpired` and the whole item as `raw.hidden`.
  - **FAFO logins** (`:::` lines) and **email:password**, both through `parseAccountLines`; `:::` lines carry the inbox.
  - A JSON file that's neither a Hayha nor a Hidden account shape, or text FAFO can't read, says "Expected StellarAIO,
    HayhaAIO or Hidden AIO accounts" / "No accounts with an email and a password were found in it".
- **Writers**, each the bot's own bytes: `acctStellar` (`email;password`, CRLF, a cell quoted for `; " CR LF` or
  leading/trailing space), `acctHayha` (a compact JSON list, `JSON.stringify`, no trailing newline; an account from a Hayha
  file keeps its `raw.hayha` untouched, so Hayha → Hayha is byte for byte, and a converted one gets `imapProvider` by the
  inbox's domain (`acctProv`, `PROVIDERS`), `site` Costco, `status` "Signed In" and an empty cookie jar — the bot signs in
  again), `acctHidden` (`exJSON`, indent 2, one Costco group; an account from a Hidden file keeps its `raw.hidden`, else a
  logged-out account with no `lastLogin` invented), `acctLogins` (`email:::password:::imap:::app`, `::::::` for none) and
  `acctEmailPass` (`email:password`). Converting to a file's own format is never offered (the source is greyed).
- **The note** (`acctNote`) names the files, warns that they hold full passwords (and IMAP app passwords when the source has
  them) in plain text, says only HayhaAIO and FAFO logins carry the IMAP access, and that a converted HayhaAIO file gets an
  empty cookie jar.
- **Tests:** `convert.test.mjs` adds an account block (sample credentials): the readers (src, counts, emails, Hidden's 2FA and
  login state, logins' inbox), the writers (Stellar and Hayha byte round-trips, Stellar into every format keeping
  email/password, Stellar → Hidden logged-out with no `lastLogin`, Hayha → logins keeping the IMAP, Hidden → Stellar keeping
  email/password, a profile Hayha not read as accounts, the file names) and the toggle (the lead, the box, the five formats, a
  convert and download, switching back clearing the file); guarded by `HAS_ACCT`, so it still passes on 1.9.173. The owner's
  real account files are never in this repo.
- Nothing gains a field (`CONV_MODE`, `CONV_APICKS` are this tab's, in memory).

From 1.9.175 the Costco master list's files are **grouped by bot** and the profiles added since the last list come on their
**own Hayha and Stellar files** (the owner, 2026-12-15, with the `master-costco-changes.txt` attachment: "create another file
for hayha and stellar for that change only… add those accounts to the master list plus create a new list so I can add those
account individual", then "all hayha first then stellar"). Costco only for now; Target's and Pokémon Center's lists are
unchanged.
- **Order:** `masterBuild`'s Costco `files`, and the worker's `MASTER_FILES` Map (the post sorts by its key order), are Hayha
  first (`master-costco-profile-hayha.Hayha`, `master-costco-logins.txt`), then Stellar (`master-costco-profile-stellar.json`,
  `-accounts-stellar.csv`, `-imap-stellar.csv`), then the changes group. `MASTER_LISTS[0].bots` (Settings' categories) is
  `[hayha, stellar]` to match.
- **The changes-only files** (`masterChangeFiles(out, newKeys, store)`): `master-costco-changes-profile-hayha.Hayha` and
  `master-costco-changes-profile-stellar.json`, the profiles under "NEW · add these to your bots" (added or re-submitted since
  the last list), each the full file's entry (same Hayha id, same account), in list order; emitted only for Costco and only
  when something is new. `masterBuild` returns `stellar` and `hayha` (parallel to `rows`); `masterChanges` returns `addIdx`
  (the new rows' indices); callers pass the new rows' keys (`out.rows[i].i`, hashes). The record (`master-snap`) keeps those
  keys as `addI` (hashes only, no card data), so Settings rebuilds the files after a reload while nothing has changed
  (`prev.addI`); a compact record clears `addI`.
- **Where they show:** appended to the post after the full files and before/with `master-costco-changes.txt` (worker order:
  changes Hayha, changes Stellar, changes.txt), and in Settings → Master list under "Changes since the last list" with Copy
  and Download (`masterFilesHTML`'s `chgFiles`). The worker's message line (`what`) is reworded Hayha-first and adds "The new
  profiles since the last list come on their own as Hayha and Stellar files too." when they're sent (`names.has(...)`).
- **Tests:** `master-list.test.mjs` (the Hayha-first order, the changes-only files slicing just the new profiles with the full
  file's account and ids, none when nothing's new, the Settings panel's Copy/Download; `CHGFILES`) and `e2e.mjs` (the worker
  posts them in the changes group, with the message line). Nothing gains a field (`addI` is in the sealed record only).

From 1.9.176 Store logins → **Import accounts takes a file**, with drag-and-drop (the owner, 2026-12-15, with a HayhaAIO 2.0
account export: "Learn this account format. Enable the ability to import the account login along with its inbox. Enable the
drag and drop feature."). `openBulkAccounts` gets a drop / click-to-browse box (`#ba-dz`, `#ba-file`, the `.dz` from Import
profiles) above its form, taking `.json,.csv,.txt,.Hayha`. A dropped or chosen file is read by `acctRead` (the converter's
reader, 1.9.174: HayhaAIO 2.0, StellarAIO `email;password`, Hidden AIO, FAFO logins `:::`, plain email:password; profiles,
codes and junk throw, shown in the box's title), then written into the Accounts box with `acctLogins` as
`email:::password:::imap email:::app password` lines, so `parseAccountLines` and the existing pipeline turn each into a login
with its inbox (the `:::` path, 1.9.170). The box's title shows "Read as &lt;format&gt; · N accounts"; the store is auto-picked
when the file names exactly one FAFO offers (`PICK_STORES`, from Hayha's `site`) and none is chosen yet, and the owner can
change it. Pasting, the provider select, Link to profiles and the summary are all as before. Tests:
`import-accounts.test.mjs` (in CI after import-bots') runs the page in Chromium as the web version: the box and its wording,
dropping a HayhaAIO file (login + inbox, Costco auto-picked, imported and linked), a StellarAIO CSV (no inbox, no auto-store),
Hidden AIO, FAFO logins and email:password files, a profile file refused with its reason, and a real drop event. It fails if
the newest page has no `id="ba-file"`. Sample data only; a real account export (live passwords and cookies) never goes in the
repo. Nothing gains a field.

From 1.9.177 a **Costco store login's inbox is optional**, like Target's (the owner, 2026-12-18, of the Costco login editor's
app password: "for costco, this is optional. can you fix it to where buyer doesn't have to input this in. without an inbox, use
the format as email:::password."; and, of Import accounts rejecting a pasted `email:::password` line, "also, fix the import
option to allow accept without imap."). Page only; the worker is unchanged (it already passes a Costco logins file's `:::`
lines through, `costcoLogins`, and never field-validates a logins file).
- **Optional** (`inboxOptional(k)` is now `k === "target" || loginOnly(k)`): a Costco login saves with no inbox when the app
  password is left empty (no error), as Target has since 1.9.158. The store login editor's Inbox tag reads **Optional for
  Costco** (store-aware, markup and the store-change handler), its line is the Costco variant of Target's (`loginInboxLine`:
  "Costco doesn't need one: leave the app password empty…"), and the profile editor's note is `GUIDE_IMAP_NOTE_COSTCO` ("An
  inbox is optional for Costco…"). The old "Costco sends a sign-in code to it, so every Costco login needs one" line is gone.
  A no-inbox Costco login is the `opt` light (**No inbox**, gray), **optional for Costco** on the Comfortable card; its hover
  (`lightTitle`) and card line (`loginNoInboxHTML`) are store-aware through the light's new `optStore` ("Costco"/"Target",
  `loginLight`). It's never counted in **Need an inbox**, the need-warning, the need filter (`loginNeedsInbox`,
  `loginFilterOk`), or the sidebar/phone red light (`loginsAttention`); the counts strip's optional count is labelled
  **No inbox** (was "No inbox, Target") since it now covers Target and Costco. Submit's window (`imapSubmitNote`) never warns
  about a Costco slot with no inbox (its `miss` already skips `inboxOptional` stores). Pokémon Center's login still needs one.
- **No-inbox logins line** (`slotImap4Line`): a Costco slot whose login has no inbox is sent as `email:::password` (two
  fields), not the four-field `email:::password::::::`. With an inbox it stays `email:::password:::imap email:::app password`.
  The worker keeps it as sent (an `fmt:"imap4"` logins file's `:::` lines pass through untouched), and a `email:::password`
  line is accepted by `/submissions` (logins files aren't field-validated). The worker's own rewrite of an older page's
  no-inbox Costco line is left as `email:::password::::::` (unreachable for new pages, and older pages required an inbox).
- **Import accounts accepts `email:::password`** (the owner's second line): `parseAccountLines` rejected a single-`:::` line
  (the `:::` branch only handled the four-field form and the two-field fallback didn't match, since `:::` splits into four
  colon-parts). It now reads a line with exactly one `:::` as `email:::password` (no inbox); a password with a single colon is
  fine, one that itself contains `:::` still needs the CSV form, and an empty password or a half-filled four-field line stays
  rejected.
- **Tests:** `target-inbox.test.mjs` (Costco now optional like Target: the editor saves with no inbox, the tag/line/light/
  counts, Pokémon Center still required), `imap-submit.test.mjs` and `costco.test.mjs` (the no-inbox Costco line is
  `email:::password`, and Submit no longer warns about a no-inbox Costco slot), and `import-accounts.test.mjs` (a pasted
  `email:::password` line is accepted, saved with no inbox). Nothing gains a field.

From 1.9.178 an inbox can **sign in to Outlook with Microsoft OAuth** instead of an app password, and **Import inboxes** reads a
whole account-manager export at once (the owner, 2026-12-25, with an export and a "Graph API ready" note: "Are we able to add
this feature to fafo?", then "Can you make it for both outlooks and stacked imap bridge?", "Can you make a guide how to get
client ID?", "What about Refresh Token?", "keep going with the importer"). The worker's Test route and desktop 17 are above;
this is the page's side.
- **The connect-method toggle** (the store login editor and Add inbox, `imapFields(i, requirePw, allowOauth)`, `wireImap`):
  **App password** (the IMAP fields as before, in `#i-imap`) or **Outlook** (`#i-oauth`): a Client ID (`i_clientid`), a refresh
  token (`i_refresh`), an optional client secret (`i_secret`) and a tenant (`i_tenant`: consumers | organizations | common),
  with a hidden `[name="i_auth"]` the toggle sets. `readImap` returns `{email, authMethod:"oauth", clientId, refreshToken,
  clientSecret, tenant, provider:"outlook", host:"outlook.office365.com", port:"993"}` for Outlook (a blank refresh token or
  secret keeps the saved one on edit), and clears the OAuth fields when switched back to App password. The editor's Test is
  hidden in Outlook mode (the inbox card's Test covers it). Two in-app guides (`openClientIdGuide`, `openRefreshGuide`,
  `[data-i-guide]`) walk through getting each from Azure, with the fast path of copying them out of the export.
- **Import inboxes** (`openImportInboxes`, the Store logins view between Add inbox and Import accounts; `parseAccountExport`):
  drop or paste the account-manager CSV, and FAFO reads each row into an inbox — Outlook OAuth when it has a Client ID and a
  refresh token (and an OAuth login type or no password), Stacked when its host is `imap.stacked.supply`, else a plain
  app-password IMAP by provider or domain — dedupes by mailbox, and creates `S.inboxes`. The summary counts "X Outlook (OAuth)
  · Y Stacked · Z app password".
- **Stacked** is a new IMAP provider (`PROVIDERS`, host `imap.stacked.supply`; `PROVIDER_BY_DOMAIN` `stacked.supply`), an
  ordinary app-password inbox.
- **Carrying the creds:** `deskAuth(i)` gives every desktop IMAP/SMTP cfg its sign-in fields — exactly `{email, password,
  host, port}` for an app-password inbox (unchanged), or the Client ID, refresh token, secret and tenant for an OAuth one —
  routed through sync, rescueSpam, Clean (scanPromos/trashPromos), listSpam/spamToInbox, trashOrderMail, forwarding (`fwdCfg`)
  and raffle (`raffleCfg`). The web version's Test (`webTestPre`, `webInboxTest`) sends the OAuth body to the worker's
  `/inbox/test`, and the inbox card's desktop Test sends the OAuth cfg to desktop 17; `ibxFp` fingerprints an OAuth inbox by
  its Client ID, tenant, refresh token and secret, so the status light is right when any of them change.
- **Connect Outlook account** (the owner, 2026-12-25: "Do both" — the account's own Client ID and a FAFO app): a Connect
  button in the OAuth editor (`imapFields`' `#i-connect`, wired in `wireImap`) opens `openConnectOutlook({clientId, tenant,
  onToken})`, Microsoft's device-code sign-in — a code to show, then poll until the mailbox is signed in, then it fills the
  refresh token (and the Client ID used, and tenant) into the editor, nothing to paste. It signs in with the typed Client ID,
  else `FAFO_MS_CLIENT_ID` (a top-level const, "" until the seller registers FAFO's app and it, the worker's `MS_CLIENT_ID`
  and the desktop's constant are set to the same public GUID; with neither, Connect asks for the account's Client ID). The
  desktop polls Microsoft through `window.pvDesktop.connectOutlookStart`/`connectOutlookPoll`; the web version through the
  worker's `/oauth/device/start`/`/oauth/device/poll` (`alertApi`, so the vault's license key, `inboxTestOn`; without a key
  it says to turn on sync or use the desktop). The refresh-token guide leads with Connect; the release note mentions it.
  `graph-inbox.test.mjs` adds the device-code window (the code shown, the refresh token filled from a pretend worker) and the
  no-Client-ID message.
- **Tests:** `graph-inbox.test.mjs` (in Chromium) covers the toggle, the Stacked preset, an OAuth save and edit (a blank
  refresh token kept, switching back clearing the OAuth fields), the guides, Connect Outlook account, `parseAccountExport`,
  and Import inboxes' dedup and summary. The owner's real export (live Client IDs, refresh tokens and secrets) never enters
  the repo; tests use sample values only. Nothing an older device would undo is added to a synced record (inboxes gain the
  OAuth fields, synced as they are, as 1.9.112 syncs a new field on an existing item).

From 1.9.179 Settings has an **IMAP bridge** so a checkout bot on this PC reads verification codes through FAFO (the owner,
2026-12-26: "I need to be able to make FAFO an inbox (imap) so that other bot can read the verification code that get sent into
fafo"; their choices, via a mockup they approved: the bot runs on the same PC, FAFO is a **live proxy** to the real inbox, and
all saved inboxes are exposed). Desktop only; the server is in the desktop app (desktop 18 above), and the page is its on/off,
connection details and lifecycle.
- **Where:** a new Settings section `s-bridge` and nav link, shown only on the desktop (`bridgeShown` = `DESK`; an older
  desktop, `pvDesktop.version < 18`, sees a "Get the newest FAFO" note, `bridgeCan`). The web version can't host a server, so
  it shows nothing.
- **State:** `S.settings.bridge` `{on, port, pass}`, in `LOCAL_SETTINGS` (per device, never synced — each PC runs its own
  server). `bridgePass` makes a `fafo-ibx-XXXX-…` password (`bridgeNewPass`, `crypto.getRandomValues`) on first turn-on.
- **The panel** (`bridgeSectionHTML`): Off with Turn on, or On with the connection card the bot copies (Host 127.0.0.1, the
  port, Encryption None, Username = the account's email, the bridge Password with Copy and Regenerate), the inboxes it can
  read (every saved inbox FAFO can sign in to, from `bridgeInboxes` via `deskAuth`; the Outlook ones pilled), Turn off and Test
  from here. `data-act` `bridge-toggle`/`bridge-copy`/`bridge-regen`/`bridge-test`.
- **Lifecycle:** `bridgeMaybeStart` (in `startApp`, if on) and `bridgeStop` (in `lock`) start/stop the server; `bridgeStart`
  sends `pvDesktop.bridgeStart({port, password, inboxes})` with the inbox credentials (to the main process only, never the
  page's DOM). `bridgeSyncInboxes` (from `render`, cheap when off) restarts it when the inboxes, port or password change while
  it's running (`bridgeSig`). The server runs only while the vault is unlocked.
- **Tests:** `.github/scripts/imap-bridge.test.mjs` (Chromium, desktop and web): the panel and nav, Turn on calling
  `bridgeStart` with the password and the usable inboxes (the no-creds one skipped), the connection details and inbox list,
  Regenerate, Test, Turn off calling `bridgeStop`, the setting being in `LOCAL_SETTINGS`, an older desktop's note, and no
  bridge on the web. The desktop server itself is `desktop/test/imap-bridge.test.cjs` (above). Settings gain `bridge` (this
  device's own).

1.9.180's page is byte for byte 1.9.179's: it re-releases it because the v1.9.179 **download** didn't open (the desktop fix
is above, in the desktop 18 entry — `imap-bridge.js` wasn't bundled). Nothing in the page changed, so installed apps and the
web version update to an identical page; the point of the bump is that the desktop download needs a published page of its
version (`build.mjs` refuses a build newer than `update.json`). The note (`release-notes/1.9.180.txt`) says it fixes the
Windows download.

From 1.9.181 an **Outlook OAuth inbox syncs without an app password** (the owner, 2026-12-27, of a plain Outlook inbox's "Add
the app password for …@outlook.com first." toast on sync). Outlook OAuth shipped in 1.9.178, and the desktop engine (v17+)
signs in to those inboxes over XOAUTH2 via `deskAuth` — but the page still decided "FAFO can sign in to this inbox" with
`i.password` in ~12 places, so an OAuth inbox (no password, only a Client ID and refresh token) was silently left out of
**email sync** (`syncOneInbox`, `syncAllInboxes` — the toast), the Sync button, Delete N canceled's Trash step, **Clean
emails / auto-clean / Find in Spam** (`cleanInboxes`, `autoCleanTargets`, the auto-clean menu), **forwarding**
(`forwardPlan`), **Target Raffle** checks (`raffleCanCheck`, `raffleRecheck`, `raffleOrdersAdded`) and the **phone
snapshot**'s Clean. Test and the IMAP bridge already accepted OAuth; sync and the rest didn't. One helper now gates them
all: `imapReady(i)` = has an email and (an app password, or a complete Outlook OAuth setup: `authMethod === "oauth"` with a
Client ID and refresh token). It's a strict superset of the old `i.password` test — a password inbox behaves exactly as
before — so only OAuth inboxes change. `cred0` in `syncOneInbox` is built from `deskAuth(inbox)` now (so the light's `ibxFp`
is right for OAuth), and the sync toast reads "Reconnect the Outlook sign-in for …" for an OAuth inbox with no token.
Page-only (no desktop change; the engine already handled OAuth). `inbox-lights.test.mjs` adds a desktop case (an OAuth inbox
syncs with XOAUTH2 creds and no app-password toast; a plain inbox with no password is still refused); `clean-rules.test.mjs`
and `send-to-buyer.test.mjs` define `imapReady` in their function sandboxes (autoCleanHTML, forwardPlan). Nothing gains a
field.

From 1.9.182 **Connect Outlook account works with nothing pasted** (the owner registered FAFO's Microsoft Entra app on
2026-12-28, after `marianacornacchio17654@outlook.com`'s password was rejected — Microsoft refuses basic IMAP password
sign-in for most Outlook accounts, so OAuth is the fix). The page's `FAFO_MS_CLIENT_ID` and the license worker's
`MS_CLIENT_ID` (`wrangler.toml` `[vars]`) are both the app's public Application (client) ID
`b2b84d69-f0e2-462c-b4d6-1beec16178b9` ("FAFO mail": any Entra tenant + personal Microsoft accounts, Allow public client
flows on, delegated IMAP.AccessAsUser.All + SMTP.Send + Microsoft Graph offline_access — the scopes Connect requests). With
it set, `openConnectOutlook`'s `cid = typedCid || FAFO_MS_CLIENT_ID` is non-empty with nothing typed, so the device-code
sign-in starts with FAFO's app instead of the "Enter the account's Client ID" message (and the Connect hint reads "or FAFO's
own app if you leave it blank"); the inbox stores that Client ID to renew its access token. The desktop reads
`FAFO_MS_CLIENT_ID` from the page over IPC — there is no separate desktop constant and no new download; it reaches installed
apps when they update to 1.9.182. The worker's `MS_CLIENT_ID` is the fallback for a `/oauth/device/*` call that sends no
Client ID (the page sends the resolved `cid`, so with `FAFO_MS_CLIENT_ID` set it's not normally hit). An account whose own
export carries a Client ID still signs in with that one (typed wins). Config only — no new UI (Connect shipped 1.9.178) and
nothing gains a field. `graph-inbox.test.mjs`'s former "no Client ID" test now asserts Connect starts the device flow with
FAFO's own app (`b2b84d69-…`); `MS_CLIENT_ID` is not among the test-only vars the worker e2e forbids in `wrangler.toml`.
Page 1.9.182 is otherwise byte for byte 1.9.181.

The **v1.9.182 desktop download** (still desktop 18: no page-facing change) and a worker deploy fix the OAuth **scope host** (the owner, 2026-12-28: Connect Outlook account returned **AADSTS70011** "resource value for 'scope' is not valid", even with the app's Exchange permissions declared). FAFO requested the scopes under `https://outlook.office365.com/` — the legacy v1 resource name — but Microsoft's v2.0 scope endpoint (what the device-code flow and token refresh use) only accepts `https://outlook.office.com/…` and rejects office365.com with AADSTS70011 (Thunderbird and Microsoft's own docs use office.com). So the four scope constants change their host to `outlook.office.com`: the worker's `msAccessToken` scope and `MS_DEVICE_SCOPE` (`license-worker/src/index.js`), and the desktop's `MS_SCOPE` and `MS_DEVICE_SCOPE` (`desktop/imap-sync.js`). The **IMAP/SMTP server host stays `outlook.office365.com`** (the connection host is correct; only the OAuth scope *resource* was wrong) — a token scoped to outlook.office.com authenticates fine to the outlook.office365.com IMAP server, as Thunderbird does. The desktop needs a new download because its token **refresh** during sync (`MS_SCOPE`) used the bad host too, so OAuth sync never actually worked before this; `desktop/package.json` → 1.9.182 (page 1.9.182 is already published, so "Release desktop app" builds it with no new page). The page is unchanged. The owner's "FAFO mail" Entra app must keep its Office 365 Exchange Online delegated permissions (IMAP.AccessAsUser.All, SMTP.Send) — those were added to a fresh directory via the app Manifest (the portal's "APIs my organization uses" has no Exchange Online service principal in a tenant with no M365). `e2e.mjs`'s two scope assertions and the worker doc above (`https://outlook.office.com/IMAP.AccessAsUser.All offline_access`) move to office.com; `desktop/test/oauth.test.cjs` checks the scope by substring (IMAP.AccessAsUser.All / SMTP.Send / offline_access), so it's unchanged. Live XOAUTH2 against real Outlook is still the owner's own test; FAFO's tests use pretend Microsoft endpoints, which is why the wrong host shipped unnoticed in 1.9.178. Never a real Client ID, token or export in this repo.

From 1.9.183 an **Outlook sign-in failure points to Reconnect Outlook account**, not an app password (the owner, 2026-12-28,
after `dolamv@outlook.com` and `nvietmonkey@outlook.com` showed the dead end "…use an app password. If Microsoft doesn't
offer one, forward your order emails to a Gmail address and add that inbox instead." — Microsoft refuses basic-auth IMAP for
most personal Outlook accounts, so the fix is OAuth, which Connect Outlook account already does; shown a before/after mockup,
"Build it"). `mailError` is unchanged (its Outlook text is still asserted across suites); the three display sites that
surfaced its app-password dead end swap in, for `i.provider === "outlook"` and an `auth`-kind failure, `OUTLOOK_FAIL_MSG`
("Microsoft didn't accept the sign-in. Outlook needs a Microsoft sign-in now, not a password.") + `outlookReconnectBtn(id)`
(a `.link` with `data-act="reconnect-outlook"`): Settings → Email import's row (`inboxRowHTML`, in place of `me.text` + Fix
password), the Store logins inbox card (`inboxStatusHTML`'s bad branch, in place of `L.why`, for any bad Outlook inbox, whose
`L.why` is `mailError`'s text through `deskWhy`/`webTestText`), and the Target Raffle fail note (`renderRaffle`, in place of
"the email or app password was refused." + Fix password). `reconnect-outlook` opens `openInboxEditor(i, {oauth:true,
connect:true})` (a new second arg): the editor mounts, switches to the Outlook (OAuth) method (`[data-i-auth="oauth"]`
clicked) and auto-starts the Microsoft device-code sign-in (`[data-i-connect]` clicked, deferred, guarded by
`document.contains(panel)`), so a failed Outlook inbox is one tap from reconnecting; `onToken` fills the refresh token and
the user saves, as Connect does. Non-Outlook providers keep their app-password advice and Fix password. Worker and desktop
are unchanged (the OAuth engine shipped in 1.9.178/1.9.182); web and installed apps get it on update. `inbox-lights.test.mjs`
adds it (the Email import row, the card, a non-Outlook provider and a connected Outlook inbox unchanged, and that the action
opens the editor on OAuth and starts Connect; gated on `HAS_RC`, so it still passes on 1.9.182, and the newest page must have
`reconnect-outlook`). Nothing gains a field. Page 1.9.183 is otherwise byte for byte 1.9.182.

From 1.9.184 inboxes are **grouped by provider, each group minimizable** (the owner, 2026-12-28: "in Setting, create an upload
feature that is able for me to upload that format inbox", "add sub categories to inboxes. For example, Gmail or Outlook or
Yahoo (once its created)", "Enable the ability to minimize it", "be able to minimize inboxes in Settings too"), and Settings →
Email import gets the **Import inboxes** button Store logins already had (openImportInboxes, 1.9.178). Page only; web on reload,
installed apps on restart. The owner's account-manager export has real credentials, so it never enters the repo or a test.
- **Grouping** (`inboxGroups(list)`): inboxes show under a heading per provider — its `providerName` (Gmail, Outlook / Hotmail,
  Yahoo, iCloud, AOL, Zoho, Stacked (IMAP bridge), Other (custom IMAP server)), in `PROVIDERS` order (`INBOX_PROV_KEYS`), each
  heading only when it has an inbox (`inboxProvKey`: a provider not in PROVIDERS, or none, buckets under `custom`). Within a
  group the list keeps its existing order (natural by email). On Store logins (`loginsInboxInner`, cards in a `.grid`) and in
  Settings → Email import (desktop only, rows in `.ibx-list`); `inboxGroupBodyHTML(groups, scope, itemFn, inner)` renders both.
- **Minimize** (`inboxMinOf`/`inboxMinSet`, modeled on the Target Raffle sections): each heading is a button
  (`data-act="inbox-fold"`, `data-scope`, `data-id` the provider key; `aria-expanded`, chevron `ic(min ? "chevR" : "chevD")`,
  "· minimized") that collapses its group. **Minimize all / Maximize all** (`inboxFoldTools`, `data-act="inbox-fold-all"`,
  only with more than one group; off by `aria-disabled` when there's nothing to do, so a keyboard's focus stays on it) sit by
  the "Inboxes" heading on Store logins and beside Sync all in Settings. Which groups are collapsed is this device's:
  `inboxMin` `{logins:[keys], settings:[keys]}` in `LOCAL_SETTINGS` (never synced; at most `INBOX_MIN_MAX` 200 a scope), per
  scope so the two screens remember their own. A fold repaints only its block in place (`inboxBlockPaint` the Store logins
  `#ibx-block`, `inboxSettingsPaint` the Settings `#ibx-settings`, not the whole `#s-email`, so the own-server form and the
  "Other ways to import" details keep their state), as `masterPaint` does, keeping scroll and the keyboard's focus; the handler
  reads `data-scope` and recomputes the shown keys for fold-all (`loginsVisibleInboxes` on Store logins, sorted `S.inboxes` in
  Settings). `loginsVisibleInboxes` is the Store logins inbox list (filter and sort) factored so the fold paint matches
  `renderLogins`. The counts strip, notes, lights, Test and the cards/rows are unchanged.
- **Import inboxes in Settings:** the DESK branch of `emailSectionHTML` adds a second button (`data-act="import-inboxes"`,
  opens the existing `openImportInboxes`) beside Add inbox, with a hint ("reads an account-manager export (CSV) and adds every
  mailbox at once — Outlook rows sign in with Microsoft, no app password"). Store logins' toolbar already had it (1.9.178);
  web Settings has no inbox list, so no button there.
- **Tests:** `inbox-lights.test.mjs` (gated on `HAS_GROUP` = `data-act="inbox-fold"`, so it still passes on 1.9.183 and the
  newest page must have it): the Import inboxes button and hint in Settings, grouping by provider in PROVIDERS order with the
  right counts, a Settings heading folding in place (focus kept, still on Settings, per-device `inboxMin.settings`), Minimize
  all / Maximize all (aria-disabled when nothing to do), the Store logins grouping and fold (scope logins), and that `inboxMin`
  is in `LOCAL_SETTINGS` and never in what sync sends. Settings gain `inboxMin` (this device's own).

From 1.9.185 **Import inboxes auto-runs Sync all afterward** (the owner, 2026-12-28, after 1.9.184's Import inboxes: "Can you
create a sync all button? Because after I uploaded I have to manually click sync that will take forever."; shown that the single
Sync all at the top of Your inboxes already syncs every inbox in every group, they asked to auto-run it on import rather than add
per-group buttons). In `openImportInboxes`' Import handler (the page), once the inboxes are pushed, persisted, the page rendered
and the dialog closed, a desktop FAFO with at least one ready inbox (`imapReady`) toasts "Added N inboxes — syncing…" and calls
`syncAllInboxes(false)` (the same full sync the Sync all button runs — every ready inbox, auto on or off), so after an import
there's nothing to press. The web version can't email-sync, so its branch (DESK false) just toasts "Added N inboxes" as before.
Page-only (no desktop or worker change); `inbox-lights.test.mjs` adds it, gated on `HAS_AUTOSYNC` (the DESK guard in the source),
so it still passes on 1.9.184: a desktop import of two OAuth inboxes syncs both automatically with the syncing toast, and the web
path (the else branch) never calls `syncAllInboxes`. Nothing gains a field.

From 1.9.186 FAFO has a **Codes tab** (the owner, 2026-12-29, with a screenshot of a verification-codes dashboard — a Message /
Code / Mailbox / Received table of "Your verification code is …" rows: "can you make fafo read codes like this?"; shown a mockup
they approved, and via a question they chose Inbox + Spam for which folders to scan). Desktop only, like Clean emails; the web
version shows the tab's "This works in the desktop app" note, and nothing of the codes is kept or synced.
- **Where it shows:** a sidebar item after Clean emails (`CAN_CODES = !!(window.pvDesktop && window.pvDesktop.listCodes)`,
  desktop 19+), and the top-bar search reads "Search mail or codes…" on it. The `view` action opens it (and refuses on a
  desktop before 19), and `renderMain` dispatches `UI.view === "codes"` to `renderCodes`.
- **Getting the codes** (`loadCodes`): per `cleanMailboxes()` inbox (each mailbox once, by `cleanBoxKey`), `window.pvDesktop.
  listCodes(Object.assign(deskAuth(ib), {days: 3, spam: true}))`, then `codeFromSubject` reads a code out of each email's
  subject. Guarded by a `gen` counter and the vault (`S`), newest first, into `CODES.rows`; `CAN_CODES` false → the desktop-only
  note.
- **`codeFromSubject(subject)`:** needs a trigger word (`CODE_TRIGGER`: code, OTP, passcode, verification/verify, one-time,
  2FA, two-factor) and a standalone 4–8 digit run (`/(?<![0-9a-z])(\d{4,8})(?![0-9a-z])/gi`), picking the run nearest a
  `code|otp|passcode|is|:` keyword, so an order number ("order 1234567 has shipped") or a year ("2026") alone is never a code.
  Page-side, so it changes with a page update and needs no new download.
- **The view** (`renderCodes`): a header, Inbox and From pickers (`#codes-inbox`, `#codes-from`, the `.o-inbox-pick` select,
  the From one reset to all when the inbox changes), Refresh, and a table of Message / Code (a teal `.codes-code` pill that
  copies on click, `data-act="codes-copy"`) / Mailbox / Received (`codeAgo`); `codesFiltered` narrows by inbox, sender and the
  top-bar `UI.q`. Empty, running and failed states.
- **Kept nowhere:** `CODES` is in memory only (`{rows, at, running, failed, inbox, from, gen}`), cleared and `gen`-bumped at
  `lock()`; no setting, no sync.
- **The desktop reader** is `listCodes` (desktop 19, above). `codes.test.mjs` runs it against a pretend IMAP server and the
  view in Chromium. Nothing gains a field.

From 1.9.187 FAFO **nudges you to download a newer desktop app when a feature needs one** (the owner, 2026-12-29: "Add a
feature to download new desktop if required in Fafo"; their choices via mockups they approved: only when a feature needs it,
FAFO downloads the zip itself, a banner plus a Settings card). The page knows the newest desktop wrapper its features rely on
(`DESK_FEATURES`, each `{v, name}`; `DESK_WANT` is the newest `v`, 19 now for the Codes tab — the in-app downloader, desktop
20, isn't a page feature, so it isn't listed and doesn't nag). `deskBehind()` is true when `pvDesktop.version < DESK_WANT`.
- **Banner** (`#desk-banner` in main, `#lock-desk` on the lock screen, both reusing the update banner's styling): "A newer
  FAFO desktop app is available … (you have vN): <the missing features>" (`deskMissingText`, newest first, three then "and
  more"), with **Download it** (or **Get it** without the in-app downloader) and **Not now**. `paintDeskBanner` (from
  `render`, `renderLock` and `setUpdateIndicators`) shows it while behind and not dismissed; a feed update that's ready or
  `needs-installer` takes priority (`deskUpdatePending`), so the two banners never stack. **Not now** stores `DESK_WANT` in
  `pv-desk-upd-dismissed` (per device; a later bump re-shows). The **Settings → Updates** card (`#desk-card` in
  `updatesSectionHTML`) shows whenever behind, ignoring the dismissal.
- **The download** (`deskAction`, the `desk-*` cases): with the in-app downloader (`CAN_DESK_DOWNLOAD`, desktop 20's
  `pvDesktop.downloadApp`) **Download it** fetches the zip (`DESKDL` state → "Downloading… N%" via `onAppDownloadProgress`,
  then "Downloaded FAFO <ver>" with the saved name, how to swap the `FAFO-win32-x64` folder, and **Show in folder**,
  `showDownload`). Without it (older apps, the web) **Get it**/**Open the download page** opens `appDownload()`
  (`fafoaco.com/download`, or GitHub's latest on the old relay). Desktop side in the "20 from the v1.9.187 download" entry.
- `.github/scripts/desk-update.test.mjs` runs the page in Chromium: no banner on the web or when up to date; the banner's
  version and feature text; Get it opening the browser; Not now dismissing (the Settings card still showing); the in-app
  download's progress → done → Show in folder; and a feed update taking priority. Nothing synced gains a field
  (`pv-desk-upd-dismissed` is per-device localStorage; `DESKDL` is in memory).

From 1.9.65, Settings → Web version & sync keeps a vault in step across the
desktop app, the web version and other computers. The license worker stores
one copy per license (`/vault`, D1 `vaults` and `vault_chunks`), sealed in the
page with the vault's own key before it's sent (`syncSeal`: gzip, then
AES-GCM). `deriveKeys` runs PBKDF2 once: its 256 bits are the vault key (the
same key `deriveKey` always made) and an HMAC of them is the access token, of
which the worker keeps only a hash; 10 wrong tokens lock the copy for 15
minutes. The license key is the copy's identity, so the web version asks for
it (or fills it in with Discord) in **Open my synced vault**
on the lock screen. Each device merges per unit, three ways, against what the
two last agreed on (`syncMerge`, between `SYNC-CORE-START` and
`SYNC-CORE-END`; `.github/scripts/sync-merge.test.mjs` tests it against the
newest page on every pull request that changes a page): list items by id, map
entries (settings, caps, subs, deletedOrders) by key, slots by value. A change
on one side wins. The same unit changed on both is merged field by field
against its starting version (`L.orig`, kept for what this device changed), and
a field both changed takes the later change (`mt`, noted within a second of the
change, also with sync off); an edit beats a deletion, except that an order
deleted on purpose (its key in `deletedOrders`) stays deleted. Never synced:
`S._local` (that device's bookkeeping: `base` hashes, `rev`, `vid`, `mt`,
`orig`), `pulls`, `LOCAL_SETTINGS`, and the email-sync progress fields on each
inbox (`SYNC_DEVICE_FIELDS`). **A new setting key, or a new field email sync
writes on an inbox, syncs unless it's added there**, so add per-device ones. A
collecting key that loses a merge goes to `shareOld`, and codes for it still
open (`openSubmissionAny`). Merges wait while a window is open or email is
syncing (`syncBlocked`). The record isn't compressed (its size would leak what's
in it), carries its revision and vault id (`seq`, `vid`, so a stale, replayed or
other copy is refused), and a vault id that changes turns sync off rather than
merging into a new copy. The page only derives the token with a 16-byte salt and
at least `ITER` rounds, whatever `/vault/info` says. A password change moves the
online copy first (`syncChangePassword`); other devices then get 403 (the old
password's token answers "password changed" and doesn't count toward the
lockout), stop retrying, and ask for the new password, or take it on the lock
screen and ask for the previous one to bring their own copy along
(`syncUnlockOnline`). Restoring a backup turns sync off; erasing a device keeps
the online copy. 1.9.65 also stops `sanitizeState` dropping `deletedOrders`,
which until then lasted only until Orbit closed.

## Pieces that live outside this repo

As of 2026-09-26, none of these are in `dolamv-coder/profile-vault-updates` or
`dolamv-coder/profile-vault`. The original local project folder was lost.

- **Relay worker**: a Cloudflare Worker (`orders`) at `https://orders.fafoaco.com`
  (`PHONE_RELAY` in the HTML from 1.9.110) and `https://orders.orbit-app.workers.dev`
  (`PHONE_RELAY_OLD`, built into every page before it). The oldest address,
  `profile-vault-orders.profile-vault-phone-relay.workers.dev`, is redirected in
  the app (`OLD_RELAYS`). Endpoints the app uses:
  - `PUT /s/:id`: encrypted order snapshot for the phone tracker (AES-GCM,
    key derived from the phone passcode; the relay can't read it).
    Authorization is `Bearer <license key>`, or a write token for a
    self-hosted relay.
  - `GET /cmd/:id` and `DELETE /cmd/:id`: encrypted requests from the phone:
    `{v:1, op:"delete", ids}` deletes orders, and `{v:1, op:"clean"}` (app
    1.9.48+) runs one Clean emails pass on auto-clean's inboxes and folders,
    even with auto-clean off. The snapshot's `canClean` shows the phone's
    Clean emails button, and `clean` carries the last result. A clean request
    stays on the relay until its pass ends. The relay just stores these, so
    new request types only need the phone page (`phone.html` in the relay)
    and the desktop to agree.
  - Web push forwarding: the app encrypts alerts itself (RFC 8291), and the
    relay only forwards them.
  - `GET /discord/ready`, `/discord/start`, `/discord/status/:r`: the manual
    "Continue with Discord" key request used by 1.9.40 only. From 1.9.41 the
    app sends these to the license worker in `license-worker/` instead.

  To recover the source, open the Cloudflare dashboard, go to Workers & Pages,
  open `orders` and choose Edit code. Or use the Cloudflare Developer Platform
  connector (`workers_get_worker_code`, which returns the bundle: `worker.js`,
  `phone.html`, its icons and jsQR). Once recovered, it should get its own repo,
  not this public one.
- **`tools/license.mjs`**: makes license keys and signs `licenses.json`. It
  holds the license private key.
- **Update signing tool and key**: produces `update.json`'s `signature`. A copy
  of the key is the `UPDATE_SIGNING_KEY` secret the publish Action uses; GitHub
  never shows a secret again, so that copy isn't a backup.

Without the two private keys, no one can issue new license keys or ship updates
that installed apps will accept. Keep them backed up somewhere safe, outside
git.

## Related repo

`dolamv-coder/profile-vault` (private) is a separate Next.js + Prisma web
dashboard with Discord OAuth login (`/api/auth/discord/callback`). It is not
the Orbit desktop app or the relay.
Claude may merge its own pull requests into main once tests pass, except changes to licenses.json
Before merging anything that ships (a new page, a worker change people see, a desktop download), send the owner
screenshots of it and wait for their go-ahead (the owner's request, 2026-10-10).
Before building anything people will see, show the owner a mockup screenshot of it first (the real page with sample data,
the change drawn over it) and build only once they've seen it (the owner's request, 2026-11-17: "lets do this from now on.
Screenshot first before building.").
