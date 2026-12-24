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
        ploidy: num(r.ploidy),
        note: [r.ploidy_note, r.pending].filter((s) => typeof s === "string" && s).join("; "),
        pending: Boolean(r.pending), // a first solve: its verdict is provisional
        scale: num(r.scale_ratio) || 1, // CN scale of this graph relative to A (its ploidy changed): coverage dots x scale
        covOnB: r.cov_on_b === true, // coverage.arrow of this dataset is already on the CN scale of B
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

const withParam = (search, key, value) => {
  const p = new URLSearchParams(search || "");
  if (value) p.set(key, value);
  else p.delete(key);
  const s = p.toString();
  return s ? `?${s}` : "";
};
// Two refits of a tumor are two reports: the report itself (set a) and <report>_setb. Both use the cells, and the cell names, of the first.
const SETB = /_setb$/;
export const SET_NAMES = { a: "Refit, segments in use today", b: "Refit, finer segments (test, wrong CN at centromeres)" };
export const baseReport = (report) => `${report ?? ""}`.replace(SETB, "");
/** The two reports of a tumor: [{ key, report, name, current }]. */
export function graphSets(report) {
  const base = baseReport(report);
  return [["a", base], ["b", `${base}_setb`]].map(([key, r]) => ({ key, report: r, name: SET_NAMES[key], current: r === report }));
}
/** The present page (window, cells, checkboxes) in the other report. */
export const reportSearch = (search, report) => withParam(search, "report", report);

/** Selected cells in the URL: abcells=<report>:<cell>,<cell> (names without the report prefix). [] for another report. */
export const CELLS_PARAM = "abcells";
export function cellsFromSearch(search, ofReport) {
  const report = baseReport(ofReport);
  const v = new URLSearchParams(search || "").get(CELLS_PARAM) || "";
  if (!report || !v.startsWith(`${report}:`)) return [];
  return v.slice(report.length + 1).split(",").filter(Boolean).map((c) => `${report}_${c}`);
}
export function cellsToSearch(search, ofReport, ids) {
  const report = baseReport(ofReport);
  const short = ids.map((id) => (`${id}`.startsWith(`${report}_`) ? `${id}`.slice(report.length + 1) : null)).filter(Boolean);
  return withParam(search, CELLS_PARAM, short.length ? `${report}:${short.join(",")}` : null);
}

/** Table filter in the URL: abrows=worse. */
export const ROWS_PARAM = "abrows";
export const ROW_FILTERS = [
  { key: "all", label: "All" },
  { key: "worse", label: "Worse" },
  { key: "better", label: "Better" },
  { key: "same", label: "Same" },
  { key: "none", label: "No comparison" },
];
const verdictKey = (r) => (r.B && r.verdict) || "none";
export const filterRows = (rows, key) => (key === "all" ? rows : rows.filter((r) => verdictKey(r) === key));
export function rowFilterFromSearch(search) {
  const v = new URLSearchParams(search || "").get(ROWS_PARAM);
  return ROW_FILTERS.some((f) => f.key === v) ? v : "all";
}
export const rowFilterToSearch = (search, key) => withParam(search, ROWS_PARAM, key === "all" ? null : key);

// bars beside the tree: ploidy of graph A and of graph B, then cell metadata fields
export const BAR_PLOIDY = { ploidyA: "A", ploidyB: "B" };
// "Region" is the fallback for tumors whose "region" holds cell names (never offered as a bar)
export const DEFAULT_BARS = ["ploidyA", "ploidyB", "clone_id", "region", "Region", "Region_Annotation", "state"];
/** Device-pixel span [x0, x1) of each bar; a ploidy bar is three strips wide. */
export function stripColumns(bars, colPx, total) {
  let k = 0;
  return bars.map((b) => {
    const x0 = Math.round(k * colPx);
    k += BAR_PLOIDY[b] ? 3 : 1;
    return [x0, Math.min(total, Math.round(k * colPx))];
  });
}

/** B fitted at another ploidy than A (its CN scale differs by more than 10%). */
export const rescaled = (B) => Boolean(B) && Math.abs(B.scale - 1) > 0.1;
/** B - A in CN. A graph B fitted at another ploidy is first brought to the scale of A, as in the export's verdict. */
export const cnDiff = (a, b, B) => (rescaled(B) ? Math.round(b / B.scale) : b) - a;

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

/** Largest change of the depth error first (either direction), then of the CN at loose ends; cells without B last. */
export function byChange(rows) {
  const size = (v) => (v == null ? -1 : Math.abs(v));
  return [...rows].sort((x, y) => size(y.dDepth) - size(x.dDepth) || size(y.dLoose) - size(x.dLoose) || x.k - y.k);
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
  return `${n} cells: ${better} better, ${same} same, ${worse} worse${rest > 0 ? `, ${rest} without a comparison` : ""}.${summary.pending > 0 ? ` ${summary.pending} are first solves, still being solved longer.` : ""}`;
}
