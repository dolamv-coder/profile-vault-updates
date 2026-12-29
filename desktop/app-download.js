// Downloads a newer FAFO desktop app (desktop 20): fetches the Windows zip to the user's Downloads folder, reporting
// progress, and returns where it landed. The renderer shows the progress and the saved path; it never gets Node access.
// Kept out of main.js so desktop/test/app-download.test.cjs can run it against a pretend server.
const fs = require("fs");
const path = require("path");

// The version out of a FAFO-Windows-<x.y.z>.zip name, else "".
function versionFromName(name) {
  const m = /FAFO-Windows-(\d+\.\d+\.\d+)\.zip$/i.exec(name || "");
  return m ? m[1] : "";
}

// The file name from the final (post-redirect) URL; only our own zip names are trusted, else a plain fallback.
function pickName(finalUrl) {
  let name = "";
  try { name = decodeURIComponent(String(finalUrl || "").split("#")[0].split("?")[0].split("/").pop() || ""); } catch (e) { name = ""; }
  return /^FAFO-Windows[-\d.]*\.zip$/i.test(name) ? name : "FAFO-Windows.zip";
}

// A path in dir that doesn't overwrite an existing file: "FAFO-Windows-1.9.187.zip" -> "... (1).zip".
function freeName(dir, name) {
  let dest = path.join(dir, name);
  if (!fs.existsSync(dest)) return dest;
  const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 1; i < 1000; i++) { dest = path.join(dir, `${base} (${i})${ext}`); if (!fs.existsSync(dest)) return dest; }
  return dest;
}

// opts: { url?, downloadsDir, fetch?, onProgress? }. Returns { path, name, version }.
async function downloadApp(opts) {
  opts = opts || {};
  const url = opts.url || "https://fafoaco.com/download";
  const downloadsDir = opts.downloadsDir;
  const fetchImpl = opts.fetch || globalThis.fetch;
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : () => {};
  if (!downloadsDir) throw new Error("No Downloads folder to save to.");
  if (typeof fetchImpl !== "function") throw new Error("No way to download here.");
  const res = await fetchImpl(url, { redirect: "follow" });
  if (!res || !res.ok) throw new Error("The download server answered " + ((res && res.status) || "nothing") + ".");
  const name = pickName(res.url || url);
  const dest = freeName(downloadsDir, name);
  const total = Number(res.headers && res.headers.get && res.headers.get("content-length")) || 0;
  await new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(dest);
    let got = 0, lastPct = -1, done = false;
    // On any failure, drop the half-written file so a broken/corrupt zip is never left behind (and retries don't pile up).
    const fail = (e) => { if (done) return; done = true; try { ws.destroy(); } catch (_) {} fs.unlink(dest, () => reject(e)); };
    ws.on("error", fail);
    const bump = (n) => { got += n; if (total) { const pct = Math.max(0, Math.min(99, Math.floor(got * 100 / total))); if (pct !== lastPct) { lastPct = pct; try { onProgress(pct); } catch (e) {} } } };
    const body = res.body;
    const reader = body && typeof body.getReader === "function" ? body.getReader() : null;
    if (reader) {
      (async () => {
        try {
          for (;;) { const r = await reader.read(); if (r.done) break; const buf = Buffer.from(r.value); bump(buf.length); if (!ws.write(buf)) await new Promise((res2) => ws.once("drain", res2)); }
          ws.end(() => { if (!done) { done = true; resolve(); } });
        } catch (e) { fail(e); }
      })();
    } else if (body && typeof body.on === "function") {
      body.on("data", (chunk) => { const buf = Buffer.from(chunk); bump(buf.length); ws.write(buf); });
      body.on("end", () => ws.end(() => { if (!done) { done = true; resolve(); } }));
      body.on("error", fail);
    } else {
      fail(new Error("The download had no content."));
    }
  });
  try { onProgress(100); } catch (e) {}
  return { path: dest, name: path.basename(dest), version: versionFromName(name) };
}

module.exports = { downloadApp, versionFromName, pickName, freeName };
