// Tests app-download.js (desktop 20): the in-app "download a newer FAFO" fetch. Runs the real downloadApp against a
// local HTTP server — a redirect to the versioned zip, progress, the saved file, a name fallback, no-overwrite, and an
// error — plus the pure helpers. No network, no Electron.
"use strict";
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { downloadApp, versionFromName, pickName, freeName } = require("../app-download");

let passed = 0, failed = 0;
const ok = (cond, name, got) => { if (cond) { passed++; console.log("ok   " + name); } else { failed++; console.log("FAIL " + name + "\n     got: " + JSON.stringify(got)); } };

// A pretend download server. /download redirects to the versioned zip; the zip streams `size` bytes in chunks so
// progress fires more than once. /fallback redirects to a non-FAFO name; /fail answers 500.
const BYTES = 200 * 1024;
function makeZip(size) { const b = Buffer.alloc(size); for (let i = 0; i < size; i++) b[i] = i & 0xff; return b; }
const ZIP = makeZip(BYTES);
const server = http.createServer((req, res) => {
  const u = req.url.split("?")[0];
  if (u === "/download") { res.writeHead(302, { Location: "/FAFO-Windows-1.9.187.zip" }); return res.end(); }
  if (u === "/fallback") { res.writeHead(302, { Location: "/download.bin" }); return res.end(); }
  if (u === "/fail") { res.writeHead(500); return res.end("nope"); }
  if (u === "/truncate") { res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": String(ZIP.length) }); res.write(ZIP.slice(0, 1024)); setTimeout(() => res.destroy(), 5); return; }
  if (u === "/FAFO-Windows-1.9.187.zip" || u === "/download.bin") {
    res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": String(ZIP.length) });
    // Write in several chunks so the reader yields progress more than once.
    let off = 0; const step = Math.ceil(ZIP.length / 8);
    const tick = () => { if (off >= ZIP.length) return res.end(); const end = Math.min(off + step, ZIP.length); res.write(ZIP.slice(off, end)); off = end; setTimeout(tick, 3); };
    return tick();
  }
  res.writeHead(404); res.end();
});

async function main() {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fafo-dl-"));

  // Pure helpers.
  ok(versionFromName("FAFO-Windows-1.9.187.zip") === "1.9.187", "versionFromName reads the version");
  ok(versionFromName("FAFO-Windows.zip") === "", "versionFromName is empty with no version");
  ok(pickName("https://x/releases/download/v1.9.187/FAFO-Windows-1.9.187.zip?token=abc") === "FAFO-Windows-1.9.187.zip", "pickName strips the query and keeps our zip name");
  ok(pickName("https://x/weird/download.bin") === "FAFO-Windows.zip", "pickName falls back for a foreign name");

  // A normal download: redirect -> versioned zip, progress, saved file, result.
  const prog = [];
  const r = await downloadApp({ url: base + "/download", downloadsDir: dir, onProgress: (p) => prog.push(p) });
  ok(r.name === "FAFO-Windows-1.9.187.zip", "saved under the versioned name", r.name);
  ok(r.version === "1.9.187", "result carries the version", r.version);
  ok(path.dirname(r.path) === dir && fs.existsSync(r.path), "saved into the Downloads folder", r.path);
  ok(fs.statSync(r.path).size === BYTES, "the whole file was written", fs.statSync(r.path).size);
  ok(Buffer.compare(fs.readFileSync(r.path), ZIP) === 0, "the bytes match what the server sent");
  ok(prog.length >= 2, "progress fired more than once", prog.length);
  ok(prog[prog.length - 1] === 100, "progress ends at 100", prog);
  ok(prog.every((p, i) => p >= 0 && p <= 100 && (i === 0 || p >= prog[i - 1])), "progress is 0..100 and never goes backward", prog);

  // Name fallback for a non-FAFO final name.
  const r2 = await downloadApp({ url: base + "/fallback", downloadsDir: dir, onProgress: () => {} });
  ok(r2.name === "FAFO-Windows.zip" && r2.version === "", "a foreign final name saves as FAFO-Windows.zip", r2);

  // No overwrite: downloading the versioned zip again lands beside the first.
  const r3 = await downloadApp({ url: base + "/download", downloadsDir: dir, onProgress: () => {} });
  ok(r3.path !== r.path && fs.existsSync(r3.path), "a second download doesn't overwrite the first", r3.path);
  ok(r3.name === "FAFO-Windows-1.9.187 (1).zip", "the second file gets a (1) suffix", r3.name);
  ok(r3.version === "1.9.187", "the version still reads from the download name", r3.version);

  // Errors.
  let threw = "";
  try { await downloadApp({ url: base + "/fail", downloadsDir: dir, onProgress: () => {} }); } catch (e) { threw = e.message; }
  ok(/answered 500/.test(threw), "a 500 throws a clear error", threw);
  threw = "";
  try { await downloadApp({ url: base + "/download" }); } catch (e) { threw = e.message; }
  ok(/Downloads folder/.test(threw), "no Downloads folder throws", threw);

  // A truncated/interrupted download must leave no partial file behind.
  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), "fafo-dl2-"));
  let trunc = false;
  try { await downloadApp({ url: base + "/truncate", downloadsDir: cleanDir, onProgress: () => {} }); } catch (e) { trunc = true; }
  ok(trunc, "a truncated download rejects");
  ok(fs.readdirSync(cleanDir).length === 0, "no partial .zip is left behind", fs.readdirSync(cleanDir));
  fs.rmSync(cleanDir, { recursive: true, force: true });

  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
