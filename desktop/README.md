# FAFO desktop app (Windows)

The app people download: an Electron shell that runs the page (`index-X.Y.Z.html` from the repo root)
and gives it `window.pvDesktop` for email (IMAP), updates and notifications. Page changes ship on
their own through `update.json`; changes to the files here need a new download.

The original project folder was lost; this is the code from the v1.9.49 download's
`resources/app.asar`, unminified, plus what came after (see git history).

The app was called Profile Vault (`Profile Vault.exe`), then Orbit (`Orbit.exe`, until the v1.9.75
download), and is FAFO (`FAFO.exe`) from the v1.9.76 download. It keeps Profile Vault's data folder
(`%APPDATA%\Profile Vault`) and Windows app ID (`com.profilevault.app`), so every rename carries the vault,
license, inboxes and page updates over, and `shortcuts.js` moves the older copies' shortcuts to it.

| File | What it does |
| --- | --- |
| `main.js` | Starts the app, the window and the IPC handlers the page calls. |
| `preload.js` | `window.pvDesktop` for the page. Its `version` tells pages what this app can do. |
| `imap-sync.js` | Email: order sync, Clean emails (scan and trash), moving orders out of Spam, Find in Spam (list it, move to the Inbox), a canceled order's emails to Trash, an order's emails on to a buyer, Target drawing wins (read-only). |
| `trust.js` | Certificates for email connections: Node's list plus the ones Windows trusts. |
| `shortcuts.js` | The Start menu shortcut (Windows takes notifications' app name from it), and moving shortcuts to an older copy over to this one. |
| `updater.js` | Checks `update.json`, verifies the page's signature, installs it on restart. |
| `update-config.json` | The update address and the public key updates must be signed with. |

## Versions

- `package.json`'s `version` is the version of the page the download starts with, and `build.mjs`
  bundles `../index-<version>.html` as `index.html`. The updater loads a downloaded page only when it's
  newer than this, so it must be a real page's version. Build a release only once that page is
  published (`update.json`).
- `preload.js`'s `version` is what pages check for features (`pvDesktop.version >= 11`). Bump it when
  the page gets something new to use. 10 was the v1.9.49 download; 11 trusts Windows' certificates and
  explains certificate errors (`CERT_ERROR` plus what it saw); 12 is the v1.9.76 download, `FAFO.exe`
  (pages name the exe by it); 13 is the v1.9.105 download, with `trashOrderMail` (Orders → Delete canceled moves
  those orders' emails to Trash); 14 is the v1.9.136 download, with `listSpam` and `spamToInbox` (Clean emails → Find
  in Spam: the page searches Spam's emails and moves the ones picked, or matching a saved search, to the Inbox), and
  `scanPromos` returning each offered email's own sender and subject (`env`), so Clean emails leaves what a saved search matches; 15 is the v1.9.139 download,
  with `findOrderMail` and `forwardMail` (Send to buyer: the store's emails about orders sent to a buyer, found by order
  number in the mailbox they came to and forwarded from it by SMTP with the same app password; `nodemailer`, which the mail
  reader already brought in, is now a dependency of its own). The v1.9.161 download is still 15: it fixes the main process's
  "Uncaught Exception: Error: Socket timeout" box (every imapflow client listens for `error`, a dropped connection says so in
  words pages read as a network problem, and `main.js` only logs an uncaught error with a network code; `test/stall.test.cjs`);
  16 is the v1.9.167 download, with `findRaffleWins`, for Target Raffle (the page's Target Raffle tab: Target's "You were
  selected in the drawing!" emails in each inbox's main folder, Trash and Spam, found by the rules the page sends and handed
  to the page whole, which reads the product, the deadline and the account that won). It only reads: folders opened with
  EXAMINE, emails fetched with BODY.PEEK. `he`, which mailparser already brought in, is now a dependency of its own (it decodes
  the emails' entities). The same download reads an email's HTML in linear time where order sync, Clean emails, a canceled
  order's emails and Send to buyer's forwards used regexes that took quadratic time on hostile HTML (seconds on 600 KB, on the
  main process): `stripTags`, `imgTags`, `dropScriptStyle`, `blockSpans` and `dropTagsLike` give the same output
  (`test/linear-html.test.cjs`), and `orderTokens`, which reads the order numbers in that text, trims a word's dashes by
  index (its `/^-+|-+$/` took minutes on a long run of dashes inside a word).

## Test, build, release

```bash
npm ci                                              # also fetches Electron 33.4.11 for the tests
ELECTRON="$(node -p "require('electron')")" npm test  # under Electron's own Node; plain `npm test` uses yours
npm run build                                       # dist/FAFO-Windows.zip
ELECTRON="$(node -p "require('electron')")" node test/check-build.mjs dist/FAFO-Windows.zip
```

The tests make throwaway certificates with openssl and run the email code against a local TLS server
posing as imap.gmail.com: normal, re-signed by antivirus, self-signed, expired, not yet valid, another
server's name, and with the antivirus root trusted by Windows. `test/order-mail.test.cjs` runs `trashOrderMail`'s search
and checks against a pretend mail server (Gmail's X-GM-RAW and other servers' SEARCH, whole-word order numbers, emails
that also name a kept order). `test/spam-move.test.cjs` runs Find in Spam's `listSpam` and `spamToInbox` against one too
(Spam's emails with a store the receiving server verified, only by the mail provider's own header, the newest 3000, a server
without MOVE, a refused move, ones gone from Spam since the list, a Spam folder rebuilt since then). `test/raffle-wins.test.cjs`
runs Target Raffle's `findRaffleWins` against one that refuses any change (Gmail's X-GM-RAW and other servers' SUBJECT search,
wins only, never cut; what each stage reads; a win's every field; known ids and where they were met; the page's rules and
the built-ins; the time budget; hostile HTML read in linear time), then through the real imapflow against a plain-TCP pretend
server, to see that only EXAMINE and BODY.PEEK go on the wire. `test/linear-html.test.cjs` checks each linear HTML helper
against the regex it replaced (300,000 random strings, the same output), and that each reads 600 KB of hostile HTML in under
200 ms, and `orderTokens` the same way (600,000 dashes inside a word). `test/powershell.test.cjs` checks the
PowerShell that reads Windows' certificates (skipped without `pwsh`). `test/shortcuts.test.cjs` runs
`shortcuts.js` against a pretend Windows profile: Orbit and Profile Vault shortcuts moving to FAFO.exe.

`build.mjs` doesn't compile anything. It takes the v1.9.49 download (Electron 33.4.11 named Orbit, with
Electron's own icon, checked by sha256) and keeps everything in it, renamed: the `FAFO-win32-x64` folder,
`FAFO.exe` (the same file with FAFO in place of Orbit in its version information, which Task Manager and
Properties show: same length, so nothing else moves) and a new `READ ME FIRST.txt`. It replaces
`resources/app.asar` with one made from these files, the locked libraries (`npm ci --omit=dev`) and the
page. That works because the exe's asar integrity fuse is off (the build checks). Changing Electron itself,
or the icon, would need a real packaging step (`@electron/packager`, with Wine for the icon on Linux).

To publish: set `package.json` to the new page's version, add `release-notes/<version>.md` (the text on
the GitHub release, for people downloading it), merge, wait for "Publish Orbit update" to ship that
page, then run **Release desktop app** from the Actions tab on main. It builds, tests and checks the zip,
then creates release `v<version>` with `FAFO-Windows.zip`, and the same zip as `Orbit-Windows.zip` and
`ProfileVault-Windows.zip` (the names older pages link to). The app's download links point at the latest
release.
