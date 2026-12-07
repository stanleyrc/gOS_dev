// Brief 66: static server for load profiling. Mimics the Apache static server of genome.med.nyu.edu
// (HTTP/1.1, no on-the-fly compression) and, with GZ=1, the data-dir .htaccess rule of brief 66:
// a request for X answered with X.jgz (gzip bytes, Content-Encoding: gzip, X's content type) when X.jgz exists
// and the client accepts gzip. Roots are tried in order (overlay first), so staged files shadow the live copy.
// Usage: PORT=3661 GZ=1 node serve_gz.js <root1> [root2 ...]
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = parseInt(process.env.PORT || "3661", 10);
const GZ = process.env.GZ === "1";
const ROOTS = process.argv.slice(2);
const MIME = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".arrow": "application/octet-stream", ".wasm": "application/wasm", ".txt": "text/plain", ".nwk": "text/plain", ".tsv": "text/plain" };

function find(rel) {
  for (const r of ROOTS) {
    const p = path.join(r, rel);
    try {
      const s = fs.statSync(p);
      if (s.isFile()) return { p, s };
    } catch (e) {
      // next root
    }
  }
  return null;
}

http
  .createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    rel = path.normalize(rel);
    let hit = find(rel);
    const type = MIME[path.extname(rel).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Cache-Control": "no-cache" };
    if (hit && GZ && !rel.endsWith(".jgz") && /gzip/.test(req.headers["accept-encoding"] || "")) {
      const gz = find(`${rel}.jgz`);
      if (gz) {
        hit = gz;
        headers["Content-Encoding"] = "gzip";
        headers.Vary = "Accept-Encoding";
      }
    }
    if (!hit) {
      if (path.extname(rel)) {
        res.writeHead(404, { "Content-Type": "text/html" });
        res.end("<html>Not Found</html>");
        return;
      }
      hit = find("index.html");
    }
    headers["Content-Length"] = hit.s.size;
    headers["Last-Modified"] = hit.s.mtime.toUTCString();
    res.writeHead(200, headers);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(hit.p).pipe(res);
  })
  .listen(PORT, "127.0.0.1", () => console.log(`serving ${ROOTS.join(" + ")} on http://127.0.0.1:${PORT} GZ=${GZ}`));
