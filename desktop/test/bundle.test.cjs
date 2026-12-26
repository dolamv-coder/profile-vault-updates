// The build (build.mjs) packages only the files in APP_FILES into resources/app.asar. Every first-party
// require("./x") reachable from the bundled entry files (main.js, preload.js) must therefore be in APP_FILES,
// or the packaged app crashes on launch with "Cannot find module './x'". 2026-12-26: imap-bridge.js was added
// to main.js's requires but not to APP_FILES, so the v1.9.179 download didn't start (owner's screenshot:
// "A JavaScript error occurred in the main process … Cannot find module './imap-bridge'"). This checks it
// independently of build.mjs's own guard, reading APP_FILES straight from the build source.
"use strict";
const fs = require("fs");
const path = require("path");

const DESK = path.join(__dirname, "..");
let failed = 0, passed = 0;
const ok = (cond, name, got) => { if (cond) passed++; else failed++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "\n     got: " + JSON.stringify(got)}`); };

// Read the APP_FILES array literal out of build.mjs (don't import it — build.mjs is ESM and runs a build).
const build = fs.readFileSync(path.join(DESK, "build.mjs"), "utf8");
const m = build.match(/export const APP_FILES = \[([^\]]*)\]/);
ok(!!m, "build.mjs has an APP_FILES array");
const APP_FILES = m ? m[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1)) : [];
const haveJs = new Set(APP_FILES.filter((f) => f.endsWith(".js")));

// BFS over first-party requires from the Electron entry points.
const seen = new Set(), queue = ["main.js", "preload.js"], missing = [];
while (queue.length) {
  const f = queue.shift();
  if (seen.has(f)) continue;
  seen.add(f);
  const src = fs.readFileSync(path.join(DESK, f), "utf8");
  for (const r of src.matchAll(/require\(\s*["']\.\/([a-zA-Z0-9_./-]+?)["']\s*\)/g)) {
    const mod = r[1].endsWith(".js") ? r[1] : r[1] + ".js";
    if (!haveJs.has(mod)) missing.push(`${f} requires "./${r[1]}" but ${mod} is not in APP_FILES`);
    else if (!seen.has(mod)) queue.push(mod);
  }
}
ok(missing.length === 0, "every first-party require reachable from main.js/preload.js is in APP_FILES", missing);

// Every bundled file actually exists on disk (a typo in APP_FILES fails the copy at build time).
const absent = APP_FILES.filter((f) => !fs.existsSync(path.join(DESK, f)));
ok(absent.length === 0, "every APP_FILES entry exists in desktop/", absent);

// Regression anchors: the modules main.js requires at the top are all bundled.
for (const mod of ["imap-sync.js", "imap-bridge.js", "updater.js", "shortcuts.js", "trust.js"])
  ok(haveJs.has(mod), `${mod} is bundled`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
