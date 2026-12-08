// Fetch side of gos-cov-tiles/1 (helpers/singleCell/trackBrowser/covTiles.js): the report's index, HTTP range reads of
// unit blocks, and a byte-bounded block cache shared by every track browser on the page.
import { fetchPlan, pickCovResolution, planBytes, splitBlocks, unitBlocks, unitCoverage, unitRowIndex, validateCovIndex, windowBins } from "../../../helpers/singleCell/trackBrowser/covTiles";

const BLOCK_CACHE_BYTES = 192 * 1024 * 1024;
const CONCURRENCY = 6;
const indexCache = new Map();
const blocks = new Map(); // `${base}|${res}|${g}|${b}` -> Uint16Array (insertion order = LRU order)
let blockBytes = 0;

function urlParam(name) {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch (e) {
    return null;
  }
}

/** Base URL of the report's tiles (dataset entry covTilesPath; ?covtiles=0 turns them off, ?covtiles=<url> overrides). */
export function covTilesBase(dataset, patient) {
  const p = urlParam("covtiles");
  if (p === "0" || !patient) return null;
  const root = p && p !== "1" ? p : dataset?.covTilesPath;
  if (!root) return null;
  return `${root.replace(/\/?$/, "/")}${patient}/cov_tiles/`;
}

/** The report's index.json as { base, idx, rowOf }, or null when there is none (callers fall back to coverage.arrow). */
export function loadCovTilesIndex(base) {
  if (!base) return Promise.resolve(null);
  if (!indexCache.has(base)) {
    indexCache.set(
      base,
      fetch(`${base}index.json`)
        .then((r) => (r.ok && !/text\/html/i.test(r.headers.get("content-type") || "") ? r.json() : null))
        .then((idx) => (idx && !validateCovIndex(idx).length ? { base, idx, rowOf: unitRowIndex(idx) } : null))
        .catch(() => null)
    );
  }
  return indexCache.get(base);
}

const keyOf = (base, res, g, b) => `${base}|${res}|${g}|${b}`;
function getBlock(k) {
  const v = blocks.get(k);
  if (v) {
    blocks.delete(k);
    blocks.set(k, v);
  }
  return v;
}
function putBlock(k, v) {
  if (blocks.has(k)) return;
  blocks.set(k, v);
  blockBytes += v.byteLength;
  while (blockBytes > BLOCK_CACHE_BYTES && blocks.size) {
    const [first, val] = blocks.entries().next().value;
    blocks.delete(first);
    blockBytes -= val.byteLength;
  }
}

async function runLimited(items, fn) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const it = items[i];
      i += 1;
      await fn(it); // eslint-disable-line no-await-in-loop
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
}

/**
 * Coverage of the units (ids) in the windows: Map id -> { x, y, binWidth, fromTiles } and stats
 * { res, requests, bytes, fetchMs, decodeMs, units, bins }. Units absent from the index are skipped.
 */
export async function loadTileCoverage(tiles, ids, windows, widthPx, chromoBins) {
  const { base, idx, rowOf } = tiles;
  const t0 = performance.now();
  const r = pickCovResolution(idx, windows, widthPx);
  if (!r) return { coverage: new Map(), stats: null };
  const C = idx.chunk_bins;
  const wb = windowBins(r, windows, C);
  const rows = ids.map((id) => rowOf.get(id)).filter((x) => x != null);
  const plan = fetchPlan(idx, r, wb, unitBlocks(rows), (g, b) => blocks.has(keyOf(base, r.res, g, b)));
  await runLimited(plan, async (p) => {
    const resp = await fetch(`${base}${r.file}`, { headers: { Range: `bytes=${p.range[0]}-${p.range[1]}` } });
    if (!resp.ok) return;
    const buf = await resp.arrayBuffer();
    // a server without range support answers 200 with the whole file: cut the planned range out of it
    const part = resp.status === 200 && buf.byteLength > p.range[1] - p.range[0] + 1 ? buf.slice(p.range[0], p.range[1] + 1) : buf;
    splitBlocks(idx, p, part).forEach((blk) => putBlock(keyOf(base, r.res, blk.g, blk.b), blk.values));
  });
  const t1 = performance.now();
  const coverage = new Map();
  let bins = 0;
  ids.forEach((id) => {
    const row = rowOf.get(id);
    if (row == null) return;
    const cov = unitCoverage(idx, r, wb, row, chromoBins, (g, b) => getBlock(keyOf(base, r.res, g, b)));
    bins += cov.x.length;
    coverage.set(id, cov);
  });
  const t2 = performance.now();
  const stats = { res: r.res, requests: plan.length, bytes: planBytes(plan), fetchMs: Math.round(t1 - t0), decodeMs: Math.round(t2 - t1), units: coverage.size, bins };
  try {
    window.__tbTilesStats = [...(window.__tbTilesStats || []).slice(-50), stats];
    performance.measure(`tb-tiles res=${r.res} units=${coverage.size} req=${plan.length} bytes=${stats.bytes}`, { start: t0, end: t2 });
  } catch (e) {
    // jsdom / old browsers
  }
  return { coverage, stats };
}
