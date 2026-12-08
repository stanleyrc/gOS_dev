// Multi-resolution copy-number tiles (gos-cov-tiles/1, skilift inst/python/gos_single_cell/gos_sc_cov_tiles.py) for the
// track browser: a locus query reads only the bins of the resolution where bins ~ pixels, for the requested units,
// with HTTP ranges, instead of every unit's whole-genome coverage.arrow. d3-free so jest can test it.
//
// File cov_<res>.u16: chunks of `chunk_bins` bins per chromosome (genome order, last chunk padded with NA); chunk g
// starts at byte g * U * C * 2 and holds unit-major rows (unit u's C bins at u * C * 2). Value = round(CN * scale).
import { toGlobal } from "./locus";

export const COV_TILES_FORMAT = "gos-cov-tiles/1";
export const UNIT_BLOCK = 64; // units cached together per chunk (one block = 64 x C x 2 bytes = 32 kB at C = 256)

const bare = (c) => `${c ?? ""}`.replace(/^chr/i, "");

/** Problems with an index.json ([] when usable). */
export function validateCovIndex(idx) {
  if (!idx || typeof idx !== "object") return ["not a JSON object"];
  const errors = [];
  if (idx.format !== COV_TILES_FORMAT) errors.push(`format must be ${COV_TILES_FORMAT}`);
  if (!(idx.chunk_bins > 0)) errors.push("chunk_bins missing");
  if (!Array.isArray(idx.units) || !idx.units.length) errors.push("no units");
  if (!Array.isArray(idx.resolutions) || !idx.resolutions.length) errors.push("no resolutions");
  return errors;
}

/** Map unit id -> row index. */
export const unitRowIndex = (idx) => new Map((idx?.units || []).map((u, i) => [u.id, i]));

const chromOf = (resEntry, chrom) => (resEntry?.chroms || []).find((c) => bare(c.name) === bare(chrom)) || null;

/** Bins of each window at one resolution: [{ k, chrom, lo, hi, n, g0, g1 }] (lo/hi chromosome bin ids, inclusive). */
export function windowBins(resEntry, windows, C) {
  return (windows || []).map((w, k) => {
    const c = chromOf(resEntry, w.chrom);
    if (!c) return { k, chrom: bare(w.chrom), lo: 0, hi: -1, n: 0, g0: 0, g1: -1, missing: true };
    const res = resEntry.res;
    const lo = Math.max(0, Math.floor((w.start - 1) / res));
    const hi = Math.min(c.nbins - 1, Math.floor((Math.max(w.start, w.end) - 1) / res));
    const n = Math.max(0, hi - lo + 1);
    return { k, chrom: bare(w.chrom), lo, hi, n, g0: c.chunk0 + Math.floor(lo / C), g1: c.chunk0 + Math.floor(hi / C), chunk0: c.chunk0 };
  });
}

/**
 * The resolution to read: the finest whose bins in the windows fit `widthPx` (about one bin per pixel), else the
 * coarsest. widthPx: total drawing width of the windows.
 */
export function pickCovResolution(idx, windows, widthPx) {
  const list = [...(idx?.resolutions || [])].sort((a, b) => a.res - b.res);
  if (!list.length) return null;
  const C = idx.chunk_bins;
  const target = Math.max(32, widthPx || 0);
  return list.find((r) => windowBins(r, windows, C).reduce((s, w) => s + w.n, 0) <= target) || list[list.length - 1];
}

/** Unit blocks (UNIT_BLOCK rows each) covering the given row indices, sorted. */
export function unitBlocks(rows) {
  return [...new Set((rows || []).filter((r) => r >= 0).map((r) => Math.floor(r / UNIT_BLOCK)))].sort((a, b) => a - b);
}

/**
 * Fetch plan for windows x unit blocks: one HTTP range per (chunk, run of consecutive blocks) not already cached.
 * Returns [{ g, b0, b1, range: [start, end] }] (inclusive byte range). cached(g, b): true when that block is in memory.
 */
export function fetchPlan(idx, resEntry, wbins, blocks, cached = () => false) {
  const U = idx.units.length;
  const C = idx.chunk_bins;
  const chunkBytes = U * C * 2;
  const chunks = new Set();
  wbins.forEach((w) => {
    for (let g = w.g0; g <= w.g1; g += 1) chunks.add(g);
  });
  const plan = [];
  [...chunks].sort((a, b) => a - b).forEach((g) => {
    let run = null;
    const flush = () => {
      if (!run) return;
      const r0 = run.b0 * UNIT_BLOCK;
      const r1 = Math.min(U - 1, (run.b1 + 1) * UNIT_BLOCK - 1);
      plan.push({ g, b0: run.b0, b1: run.b1, range: [g * chunkBytes + r0 * C * 2, g * chunkBytes + (r1 + 1) * C * 2 - 1] });
      run = null;
    };
    blocks.forEach((b) => {
      if (cached(g, b)) return flush();
      if (run && b === run.b1 + 1) run.b1 = b;
      else {
        flush();
        run = { b0: b, b1: b };
      }
      return null;
    });
    flush();
  });
  return plan;
}

/** Split a fetched plan item's bytes into per-block Uint16Arrays: [{ g, b, values }] (values: rows x C). */
export function splitBlocks(idx, item, buffer) {
  const U = idx.units.length;
  const C = idx.chunk_bins;
  const all = new Uint16Array(buffer.byteLength % 2 ? buffer.slice(0, buffer.byteLength - 1) : buffer);
  const out = [];
  for (let b = item.b0; b <= item.b1; b += 1) {
    const r0 = b * UNIT_BLOCK - item.b0 * UNIT_BLOCK;
    const rows = Math.min(UNIT_BLOCK, U - b * UNIT_BLOCK);
    out.push({ g: item.g, b, values: all.subarray(r0 * C, (r0 + rows) * C) });
  }
  return out;
}

/**
 * Coverage of one unit in the windows from cached blocks, in the shape the track rows draw ({ x, y, binWidth }):
 * x = global position of each bin start (sorted, windows deduplicated), y = CN (NaN for NA or a missing block).
 * blockOf(g, b) -> Uint16Array (rows x C) or undefined.
 */
export function unitCoverage(idx, resEntry, wbins, row, chromoBins, blockOf) {
  const C = idx.chunk_bins;
  const scale = idx.scale || 100;
  const na = idx.na ?? 65535;
  const res = resEntry.res;
  const b = Math.floor(row / UNIT_BLOCK);
  const rIn = row - b * UNIT_BLOCK;
  const segs = wbins
    .filter((w) => w.n > 0)
    .map((w) => ({ w, g0: toGlobal(chromoBins, w.chrom, w.lo * res + 1) }))
    .filter((s) => Number.isFinite(s.g0))
    .sort((p, q) => p.g0 - q.g0);
  const total = segs.reduce((s, x) => s + x.w.n, 0);
  const x = new Float64Array(total);
  const y = new Float32Array(total);
  let n = 0;
  let missing = 0;
  let last = -Infinity;
  segs.forEach(({ w }) => {
    for (let i = w.lo; i <= w.hi; i += 1) {
      const gx = toGlobal(chromoBins, w.chrom, i * res + 1);
      if (!(gx > last)) continue;
      const g = w.chunk0 + Math.floor(i / C);
      const blk = blockOf(g, b);
      let v = NaN;
      if (!blk) missing += 1;
      else {
        const q = blk[rIn * C + (i % C)];
        if (q !== na) v = q / scale;
      }
      x[n] = gx;
      y[n] = v;
      n += 1;
      last = gx;
    }
  });
  return { x: x.subarray(0, n), y: y.subarray(0, n), binWidth: res, fromTiles: true, missingBins: missing };
}

/** Bytes a plan reads. */
export const planBytes = (plan) => (plan || []).reduce((s, p) => s + (p.range[1] - p.range[0] + 1), 0);
