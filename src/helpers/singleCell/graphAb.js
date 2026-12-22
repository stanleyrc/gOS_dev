// Graph A/B view (tab 22): two genome-graph layers of the same cells (graph_ab.json, ab/) on one tree. d3-free (jest).
// Layer A is the graph set in use, B the new one. Missing values stay missing: B is never filled in from A.
import { buildBinIndex, hexToRgb, packRGBA, toGlobal } from "./matrix";

export const AB_FILE = "graph_ab.json";
export const AB_PARAM = "abshow";
export const VIEWS = ["A", "B", "D"]; // D = B - A
export const DEFAULT_VIEWS = ["A", "B"];
export const MISSING_U16 = 65535;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** One cell's record in one layer, or null when the layer has no graph for it. */
const cellLayer = (r) =>
  r
    ? {
        file: r.file || null,
        loose: num(r.loose),
        depthErr: num(r.depth_err),
        gapFirst: num(r.gap_first),
        gapLast: num(r.gap_last),
        solved: typeof r.solved === "boolean" ? r.solved : null,
        cnMax: num(r.cn_max),
        scale: num(r.scale_ratio) || 1, // CN scale of this graph relative to A (its ploidy changed): coverage dots x scale
      }
    : null;

/** graph_ab.json -> { patient, updated, layers: { A, B }, cells: Map(id -> { A, B, bMissing, same, verdict }), summary }. */
export function parseGraphAb(raw) {
  if (!raw || typeof raw !== "object" || !raw.cells) throw new Error("graph_ab.json has no cells");
  const layers = {};
  (raw.layers || []).forEach((l) => (layers[l.id] = l));
  const cells = new Map();
  Object.entries(raw.cells).forEach(([id, c]) => {
    const B = cellLayer(c.B);
    cells.set(id, {
      A: cellLayer(c.A),
      B,
      bMissing: B ? null : c.b_missing || "no reason given in the export",
      same: c.same === true,
      verdict: ["better", "same", "worse"].includes(c.verdict) ? c.verdict : null,
    });
  });
  return { patient: raw.patient || "", updated: raw.updated || "", layers, cells, summary: raw.summary || null };
}

const TEST_TEXT = "Test graphs, not the final refit";
/** Status tag of the new layer: a test unless its status says otherwise; none once it is final. */
export function layerTag(layer) {
  const status = layer?.status || "test";
  return status === "final" ? null : `B: ${status === "test" ? TEST_TEXT : status}`;
}
/** The layer's note without the words the tag already shows. */
export function layerNote(layer) {
  const s = (layer?.note || "").replace(new RegExp(`^${TEST_TEXT}[:.]?\\s*`), "");
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

/** Shown views from ?abshow=A,B,D (order fixed; the default when absent; "none" = nothing shown). */
export function viewsFromSearch(search) {
  const v = new URLSearchParams(search || "").get(AB_PARAM);
  if (v == null) return DEFAULT_VIEWS;
  const want = v.split(",");
  return VIEWS.filter((k) => want.includes(k));
}
export function viewsToSearch(search, views) {
  const p = new URLSearchParams(search || "");
  const list = VIEWS.filter((k) => views.includes(k));
  if (list.join() === DEFAULT_VIEWS.join()) p.delete(AB_PARAM);
  else p.set(AB_PARAM, list.length ? list.join(",") : "none");
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Little-endian uint16 matrix (cells x bins, row-major); throws when the size does not match. */
export function decodeU16(buffer, nRows, nBins) {
  if (!buffer || buffer.byteLength !== nRows * nBins * 2) throw new Error(`matrix has ${buffer ? buffer.byteLength : 0} bytes, expected ${nRows * nBins * 2}`);
  return new Uint16Array(buffer);
}

/**
 * One list of display bins from the genome-wide level and the fine windows: 100 kb bins outside the windows (trimmed at
 * their edges) and the windows' own bins inside. Each bin remembers its source: src -1 = genome level, k = windows[k],
 * and its column there. level: cn_binned.json levels["100kb"]; windows: [{ chr, start, end, bin_size, n_bins }].
 */
export function combineBins(level, windows, chromoBins) {
  const chromosome = [];
  const start = [];
  const end = [];
  const src = [];
  const col = [];
  const push = (c, s, e, k, b) => {
    chromosome.push(c);
    start.push(s);
    end.push(e);
    src.push(k);
    col.push(b);
  };
  const bare = (c) => `${c}`.replace(/^chr/, "");
  const wins = windows.map((w) => ({ chr: bare(w.chr), start: w.start, end: w.start + w.n_bins * w.bin_size - 1 }));
  level.chromosomes.forEach((c) => {
    const mine = wins.filter((w) => w.chr === bare(c.chr)).sort((a, b) => a.start - b.start);
    for (let b = 0; b < c.n_bins; b += 1) {
      const s = b * level.bin_size + 1;
      const e = s + level.bin_size - 1;
      let from = s;
      mine.forEach((w) => {
        if (w.end < from || w.start > e) return;
        if (w.start > from) push(c.chr, from, w.start - 1, -1, c.first_bin + b);
        from = w.end + 1;
      });
      if (from <= e) push(c.chr, from, e, -1, c.first_bin + b);
    }
  });
  windows.forEach((w, k) => {
    // overlapping windows: the first one listed owns the shared bases
    for (let b = 0; b < w.n_bins; b += 1) {
      const s = w.start + b * w.bin_size;
      if (wins.slice(0, k).some((v) => v.chr === bare(w.chr) && s >= v.start && s <= v.end)) continue;
      push(w.chr, s, s + w.bin_size - 1, k, b);
    }
  });
  return { index: buildBinIndex({ chromosome, start, end }, chromoBins), src: Int16Array.from(src), col: Int32Array.from(col) };
}

/** Value reader of one layer: (matrix row, display bin) -> CN or NaN. mats: { genome: Uint16Array, windows: [Uint16Array|null] }. */
export function layerReader(bins, mats, nGenomeBins, windows) {
  return (row, bin) => {
    if (row < 0 || bin < 0) return NaN;
    const k = bins.src[bin];
    const m = k < 0 ? mats.genome : mats.windows[k];
    if (!m) return NaN;
    const v = m[row * (k < 0 ? nGenomeBins : windows[k].n_bins) + bins.col[bin]];
    return v === MISSING_U16 || v === undefined ? NaN : v;
  };
}

// B - A: blue = B lower, red = B higher, neutral gray at zero (steps by size, amplicons differ by tens of copies)
export const DIFF_STEPS = [
  { max: -21, color: "#053061", label: "-21 or less" },
  { max: -6, color: "#2166AC", label: "-20 to -6" },
  { max: -3, color: "#5B9FCB", label: "-5 to -3" },
  { max: -1, color: "#A9CFE5", label: "-2, -1" },
  { max: 0, color: "#EDEDED", label: "0" },
  { max: 2, color: "#F7BFA0", label: "+1, +2" },
  { max: 5, color: "#E0795F", label: "+3 to +5" },
  { max: 20, color: "#B2182B", label: "+6 to +20" },
  { max: Infinity, color: "#67001F", label: "+21 or more" },
];
export const diffStep = (d) => DIFF_STEPS.find((s) => d <= s.max);
export function diffColorer(missingHex) {
  const packed = DIFF_STEPS.map((s) => packRGBA(hexToRgb(s.color)));
  const missing = packRGBA(hexToRgb(missingHex));
  return (d) => (Number.isFinite(d) ? packed[DIFF_STEPS.findIndex((s) => d <= s.max)] : missing);
}

const PLACES = {
  MGH304: [{ label: "CDK4", chr: "12", start: 56700000, end: 58700000 }],
  MGH303: [{ label: "CDK4-MDM2", chr: "12", start: 57000000, end: 70000000 }],
  MGH302: [{ label: "EGFR", chr: "7", start: 47000000, end: 73300000 }],
  BWH70: [{ label: "EGFR", chr: "7", start: 54000000, end: 56500000 }],
};
/** Shortcuts of a patient: the fixed places, then the exported fine windows not already covered by one of them. */
export function placesFor(patient, windows = []) {
  const fixed = PLACES[`${patient}`.split("_")[0]] || [];
  const extra = windows
    .map((w) => ({ label: w.label || w.name, chr: `${w.chr}`.replace(/^chr/, ""), start: w.start, end: w.end }))
    .filter((w) => !fixed.some((p) => p.label === w.label));
  return [...fixed, ...extra];
}
export function placeDomain(place, chromoBins) {
  const a = toGlobal(chromoBins, place.chr, place.start);
  const b = toGlobal(chromoBins, place.chr, place.end);
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
}

const delta = (a, b) => (a == null || b == null ? null : b - a);
/** Table rows in tree order. */
export function abRows(cells, order, cladeOf = () => null) {
  return order
    .filter((id) => cells.has(id))
    .map((id, k) => {
      const c = cells.get(id);
      return {
        id, k, clade: cladeOf(id), A: c.A, B: c.B, bMissing: c.bMissing, same: c.same, verdict: c.verdict,
        dLoose: delta(c.A?.loose ?? null, c.B?.loose ?? null),
        dDepth: delta(c.A?.depthErr ?? null, c.B?.depthErr ?? null),
      };
    });
}

/** Compare numbers with nulls last in both sort directions (antd passes the direction as third argument). */
export const nullsLast = (get) => (x, y, dir) => {
  const a = get(x);
  const b = get(y);
  if (a == null && b == null) return 0;
  if (a == null) return dir === "descend" ? -1 : 1;
  if (b == null) return dir === "descend" ? 1 : -1;
  return a - b;
};

/** "105 cells: 20 better, 80 same, 5 worse." from the export's own counts; the rest have no verdict. */
export function summaryLine(summary) {
  if (!summary) return "Summary not available (none in the export).";
  const { n = 0, better = 0, same = 0, worse = 0 } = summary;
  const rest = n - better - same - worse;
  return `${n} cells: ${better} better, ${same} same, ${worse} worse${rest > 0 ? `, ${rest} without a comparison` : ""}.`;
}

/**
 * One graph (complex.json) ready to draw on genome-wide coordinates: segments, ALT junctions and loose ends. The open
 * ends of a chromosome (outer side of its first and last segment) are telomeres, not loose ends, and are left out.
 */
export function graphShapes(graph, chromoBins) {
  const out = { segments: [], alts: [], loose: [] };
  if (!graph || !Array.isArray(graph.intervals)) return out;
  const byId = new Map();
  const edge = new Map(); // chromosome -> [first start, last end]
  graph.intervals.forEach((iv) => {
    const g0 = toGlobal(chromoBins, iv.chromosome, iv.startPoint);
    const g1 = toGlobal(chromoBins, iv.chromosome, iv.endPoint);
    if (!Number.isFinite(g0)) return;
    const cn = iv.y == null ? NaN : Number(iv.y);
    const s = { iid: Number(iv.iid), chr: `${iv.chromosome}`.replace(/^chr/, ""), start: iv.startPoint, end: iv.endPoint, g0, g1, cn };
    byId.set(s.iid, s);
    out.segments.push(s);
    const e = edge.get(s.chr);
    edge.set(s.chr, e ? [Math.min(e[0], s.start), Math.max(e[1], s.end)] : [s.start, s.end]);
  });
  const endOf = (signed) => {
    const s = byId.get(Math.abs(Number(signed)));
    if (!s) return null;
    const right = Number(signed) > 0;
    return { chr: s.chr, pos: right ? s.end : s.start, g: right ? s.g1 : s.g0, cn: s.cn, right };
  };
  (graph.connections || []).forEach((c) => {
    const cn = c.weight == null ? null : Number(c.weight);
    if (c.type === "ALT" && c.source != null && c.sink != null) {
      const a = endOf(c.source);
      const b = endOf(c.sink);
      if (a && b) out.alts.push({ a, b, cn, title: c.title || "" });
    } else if (c.type === "LOOSE") {
      const e = endOf(c.source != null ? c.source : c.sink);
      if (!e) return;
      const [lo, hi] = edge.get(e.chr);
      if (e.right ? e.pos === hi : e.pos === lo) return;
      out.loose.push({ ...e, copies: cn });
    }
  });
  return out;
}

const niceTop = (v) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((s) => s >= v - 1e-9);
};
/** Shared CN axis top of a cell's lanes: the highest segment of any graph in view and the 99.5th percentile of coverage. */
export function sharedTop(shapesList, coverage, domains) {
  let top = 0;
  shapesList.forEach((sh) =>
    (sh?.segments || []).forEach((s) => {
      if (Number.isFinite(s.cn) && s.cn > top && domains.some((d) => s.g1 >= d[0] && s.g0 <= d[1])) top = s.cn;
    })
  );
  if (coverage?.x?.length) {
    const vals = [];
    domains.forEach((d) => {
      const [i0, i1] = sliceOf(coverage.x, d);
      const step = Math.max(1, Math.floor((i1 - i0) / 20000));
      for (let i = i0; i < i1; i += step) if (Number.isFinite(coverage.y[i])) vals.push(coverage.y[i]);
    });
    vals.sort((a, b) => a - b);
    if (vals.length) top = Math.max(top, vals[Math.min(vals.length - 1, Math.floor(0.995 * vals.length))]);
  }
  return niceTop(Math.max(4, top * 1.05));
}

/** [first, last) indices of the sorted positions xs inside a domain. */
export function sliceOf(xs, [d0, d1]) {
  const lower = (v) => {
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (xs[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return [lower(d0), lower(d1)];
}
