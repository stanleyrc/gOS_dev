// Brief 66: cold-load profile of a gOS single-cell report in headless Chrome.
// Usage: node profile_load.js <out_prefix> <url> [--click]
// env: LATENCY (ms per request, default 0), MBPS (download Mbit/s, default 0 = unlimited), THROTTLE (CPU, default 1),
//      MAXWAIT (s, default 300), SHOTS (1: screenshots at paint and at the end)
// Records: requests (count by kind, status, wire bytes), time to first heatmap paint (a .sc-heatmap-row canvas with
// non-blank pixels), time to interactive (end of the last long task before 3 s without one, after the paint),
// main-thread task / script time (CDP Performance metrics) and JS heap, all from navigation start.
// --click: after interactive, click a heatmap row and time the requests it starts until they settle.
const fs = require("fs");
const { chromium } = require("/gpfs/data/imielinskilab/Git/higlass/node_modules/playwright-core");
const exe = process.env.CHROME || fs.readdirSync(`${process.env.HOME}/.cache/ms-playwright`).filter((d) => d.startsWith("chromium_headless_shell")).map((d) => `${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const kindOf = (u) => {
  const p = u.split("?")[0];
  if (/datafiles[^/]*\.json$/.test(p)) return "datafiles.json";
  const m = /\/([^/]+)$/.exec(p);
  const f = m ? m[1] : p;
  if (/\.(js|css|html|png|ico|svg|woff2?)$/.test(f) && !/\/data\//.test(p)) return "app";
  return f.replace(/^.*\.(chunk\.js)$/, "$1");
};

(async () => {
  const [prefix, url, ...flags] = process.argv.slice(2);
  const click = flags.includes("--click");
  const LAT = Number(process.env.LATENCY || 0);
  const MBPS = Number(process.env.MBPS || 0);
  const THR = Number(process.env.THROTTLE || 1);
  const MAXWAIT = Number(process.env.MAXWAIT || 300) * 1000;
  const b = await chromium.launch({ executablePath: exe, args: ["--no-sandbox", "--enable-precise-memory-info"] });
  const ctx = await b.newContext({ viewport: { width: 1700, height: 1100 } });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  if (LAT || MBPS) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: LAT, downloadThroughput: MBPS ? (MBPS * 1e6) / 8 : -1, uploadThroughput: -1 });
  if (THR > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: THR });
  await cdp.send("Performance.enable");
  const reqs = new Map();
  let t0 = null;
  cdp.on("Network.requestWillBeSent", (e) => {
    if (t0 === null) t0 = e.timestamp;
    reqs.set(e.requestId, { url: e.request.url, method: e.request.method, start: e.timestamp });
  });
  cdp.on("Network.responseReceived", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.status = e.response.status;
      r.enc = (e.response.headers["Content-Encoding"] || e.response.headers["content-encoding"] || "");
    }
  });
  cdp.on("Network.loadingFinished", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.bytes = e.encodedDataLength;
      r.end = e.timestamp;
    }
  });
  cdp.on("Network.loadingFailed", (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.failed = e.errorText;
      r.end = e.timestamp;
    }
  });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
  await p.addInitScript(() => {
    window.__lt = [];
    try {
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([e.startTime, e.duration]))).observe({ type: "longtask", buffered: true });
    } catch (e) {
      // no long task API
    }
  });
  const wall0 = Date.now();
  p.goto(url, { timeout: MAXWAIT }).catch((e) => errs.push(`goto ${e.message.slice(0, 120)}`));
  // first heatmap paint: poll every 100 ms
  let paintMs = null;
  let rowsPainted = null;
  while (Date.now() - wall0 < MAXWAIT) {
    await sleep(100);
    const r = await p
      .evaluate(() => {
        const cs = [...document.querySelectorAll(".sc-heatmap-row canvas")];
        for (const c of cs) {
          if (c.width < 50 || c.height < 20) continue;
          try {
            const g = c.getContext("2d");
            const w = Math.min(c.width, 400);
            const h = Math.min(c.height, 400);
            const d = g.getImageData(Math.floor((c.width - w) / 2), 0, w, h).data;
            let n = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240)) n += 1;
            if (n > 500) return { t: performance.now(), h: c.height, n: cs.length };
          } catch (e) {
            // webgl or tainted
          }
        }
        return null;
      })
      .catch(() => null);
    if (r) {
      paintMs = Math.round(r.t);
      rowsPainted = r.h;
      break;
    }
  }
  if (process.env.SHOTS === "1") await p.screenshot({ path: `${prefix}_paint.png` }).catch(() => null);
  // interactive: 3 s without a long task (or MAXWAIT)
  let tti = null;
  while (Date.now() - wall0 < MAXWAIT) {
    await sleep(500);
    const s = await p.evaluate(() => ({ now: performance.now(), lt: window.__lt })).catch(() => null);
    if (!s) continue;
    const lastEnd = s.lt.reduce((m, [st, d]) => Math.max(m, st + d), 0);
    const pending = [...reqs.values()].filter((r) => r.end === undefined && !/worker\.js|asset-manifest|higlass\.io/.test(r.url)).length;
    if (s.now - Math.max(lastEnd, paintMs || 0) > 3000 && pending === 0) {
      tti = Math.round(Math.max(lastEnd, paintMs || 0));
      break;
    }
  }
  const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const lt = await p.evaluate(() => window.__lt).catch(() => []);
  const gb = await p.evaluate(() => window.__gosGraphBundle || null).catch(() => null);
  const all = [...reqs.values()];
  const byKind = {};
  all.forEach((r) => {
    const k = kindOf(r.url);
    const o = (byKind[k] = byKind[k] || { n: 0, bytes: 0, s404: 0 });
    o.n += 1;
    o.bytes += r.bytes || 0;
    if (r.status === 404) o.s404 += 1;
  });
  const lastNet = Math.round(1000 * (Math.max(...all.filter((r) => !/asset-manifest/.test(r.url)).map((r) => r.end || 0)) - t0));
  const out = {
    url,
    latency_ms: LAT,
    mbps: MBPS,
    cpu_throttle: THR,
    first_heatmap_paint_ms: paintMs,
    heatmap_canvas_height: rowsPainted,
    interactive_ms: tti,
    last_network_ms: lastNet,
    requests: all.length,
    bytes_wire: all.reduce((s, r) => s + (r.bytes || 0), 0),
    gzip_responses: all.filter((r) => /gzip/.test(r.enc || "")).length,
    main_thread_task_ms: Math.round(1000 * (m.TaskDuration || 0)),
    script_ms: Math.round(1000 * (m.ScriptDuration || 0)),
    layout_ms: Math.round(1000 * (m.LayoutDuration || 0)),
    js_heap_used_mb: Math.round((m.JSHeapUsedSize || 0) / 1e5) / 10,
    js_heap_total_mb: Math.round((m.JSHeapTotalSize || 0) / 1e5) / 10,
    long_tasks: lt.length,
    long_task_ms: Math.round(lt.reduce((s, x) => s + x[1], 0)),
    longest_tasks: lt.map((x) => [Math.round(x[0]), Math.round(x[1])]).sort((a, c) => c[1] - a[1]).slice(0, 8),
    by_kind: Object.fromEntries(Object.entries(byKind).sort((a, c) => c[1].n - a[1].n).slice(0, 25)),
    graph_bundle: gb,
    errs: errs.slice(0, 10),
  };
  if (click && paintMs) {
    const before = reqs.size;
    const tc = Date.now();
    const canvas = await p.$(".sc-heatmap-row canvas");
    const box = canvas && (await canvas.boundingBox());
    if (box) {
      await p.mouse.click(box.x + box.width / 2, box.y + Math.min(box.height / 2, 300));
      let settled = null;
      while (Date.now() - tc < 60000) {
        await sleep(100);
        const mine = [...reqs.values()].slice(before);
        if (Date.now() - tc > 1500 && mine.every((r) => r.end !== undefined)) {
          settled = mine.length ? Math.round(1000 * (Math.max(...mine.map((r) => r.end)) - Math.min(...mine.map((r) => r.start)))) : 0;
          out.click = { requests: mine.length, kinds: mine.map((r) => kindOf(r.url)), net_span_ms: settled, bytes: mine.reduce((s, r) => s + (r.bytes || 0), 0) };
          break;
        }
      }
      if (process.env.SHOTS === "1") await p.screenshot({ path: `${prefix}_click.png` }).catch(() => null);
    } else out.click = { error: "no heatmap canvas" };
  }
  // one cell's graph + coverage on demand (what a click / pick fetches), under the same network emulation
  if (process.env.CELL) {
    out.cell_fetch = await p
      .evaluate(async (base) => {
        const t = performance.now();
        const [g, c] = await Promise.all([fetch(`${base}/complex.json`).then((r) => r.json()), fetch(`${base}/coverage.arrow`).then((r) => r.arrayBuffer())]);
        return { ms: Math.round(performance.now() - t), intervals: g.intervals.length, coverage_bytes: c.byteLength };
      }, process.env.CELL)
      .catch((e) => ({ error: `${e}` }));
  }
  if (process.env.SHOTS === "1") await p.screenshot({ path: `${prefix}_end.png` }).catch(() => null);
  fs.writeFileSync(`${prefix}.json`, JSON.stringify(out, null, 1));
  fs.writeFileSync(`${prefix}_requests.tsv`, all.map((r) => [Math.round(1000 * (r.start - t0)), r.end ? Math.round(1000 * (r.end - t0)) : "", r.status || "", r.bytes || 0, r.enc || "", r.url.replace(/^https?:\/\/[^/]+/, "")].join("\t")).join("\n"));
  console.log(JSON.stringify({ ...out, by_kind: undefined, longest_tasks: undefined }));
  await b.close();
})();
