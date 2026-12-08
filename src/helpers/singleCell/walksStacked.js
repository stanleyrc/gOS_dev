// Stacked walks in the cohort "ecDNA walks" view: selection in the URL, walk geometry from walks.json (or the index
// coordinates), the concatenated multi-chromosome axis, lane layout, cell ordering for the cells x walks heat map,
// co-carriage of walk pairs and a log color scale. d3-free so jest can test it.

export const STACK_MAX = 40; // lanes drawn at once ("show all filtered" keeps the first STACK_MAX)
export const STACK_DEFAULTS = { color: "tumor", order: "tree", sortBy: "", scale: "all", numbers: false };

// tumor colors (Tableau 10, as paperExplorer) and walk colors (Tableau 10 then Dark2)
export const TUMOR_PALETTE = ["#4E79A7", "#F28E2B", "#59A14F", "#E15759", "#76B7B2", "#EDC948", "#B07AA1", "#FF9DA7", "#9C755F", "#BAB0AC"];
export const WALK_PALETTE = [...TUMOR_PALETTE, "#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"];

const listOf = (v) => (v ? `${v}`.split(",").map((x) => x.trim()).filter(Boolean) : []);
const chrOf = (c) => `${c ?? ""}`.replace(/^chr/i, "");

/** Cell-id key without separators / case (walk cell ids may be spelled differently from the report's). */
export const idKey = (x) => `${x}`.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Selection and stacked-view options from a query string (?wsel=k1,k2&wscol=walk&wsord=clade&wssort=<key>&wsscale=tumor&wsnum=1). */
export function parseStackState(search = "") {
  const p = new URLSearchParams(search);
  return {
    keys: listOf(p.get("wsel")),
    color: p.get("wscol") === "walk" ? "walk" : "tumor",
    order: p.get("wsord") === "clade" ? "clade" : "tree",
    sortBy: p.get("wssort") || "",
    scale: p.get("wsscale") === "tumor" ? "tumor" : "all",
    numbers: p.get("wsnum") === "1",
  };
}

/** Query string with the selection / options written in (defaults removed), other parameters kept. */
export function withStackState(search = "", s = {}) {
  const p = new URLSearchParams(search);
  const set = (k, v) => (v ? p.set(k, v) : p.delete(k));
  set("wsel", (s.keys || []).join(","));
  set("wscol", s.color === "walk" ? "walk" : "");
  set("wsord", s.order === "clade" ? "clade" : "");
  set("wssort", s.sortBy || "");
  set("wsscale", s.scale === "tumor" ? "tumor" : "");
  set("wsnum", s.numbers ? "1" : "");
  const q = p.toString();
  return q ? `?${q}` : "";
}

/** The first `max` keys of the filtered rows, and whether the list was cut. */
export function capSelection(rows = [], max = STACK_MAX) {
  const keys = rows.map((r) => r.key).filter(Boolean);
  return { keys: keys.slice(0, max), cut: Math.max(0, keys.length - max) };
}

/** Walk file of a walk set: current -> walks.json, peel_v4 -> walks_peel_v4.json; others have no file (null). */
export function walkFileOf(walkSet) {
  if (!walkSet || walkSet === "current") return "walks.json";
  if (/^[A-Za-z0-9_]+$/.test(walkSet) && walkSet !== "figure") return `walks_${walkSet}.json`;
  return null;
}

/** Nodes from an index coordinates string ("7:1-10;chr7:20-30(+)"); strand "+" when not given. */
export function nodesFromCoordinates(coords) {
  return `${coords || ""}`
    .split(/[;,]/)
    .map((s) => s.trim())
    .map((s) => /^(?:chr)?([0-9XYMxym]+):([0-9]+)-([0-9]+)(?:\(([+-])\))?$/.exec(s.replace(/\s/g, "")))
    .filter(Boolean)
    .map((m) => ({ chromosome: m[1].toUpperCase(), start: Number(m[2]), end: Number(m[3]), strand: m[4] || "+", cn: null }));
}

/**
 * One lane's walk: geometry and per-cell copies from the walks.json walk (`walk`, may be null) else the index row's
 * coordinates (no junctions, no cells). `source` says which.
 */
export function stackWalk(row, walk = null) {
  if (walk && Array.isArray(walk.nodes) && walk.nodes.length) {
    const nodes = walk.nodes.map((n) => ({ chromosome: chrOf(n.chromosome), start: Number(n.start), end: Number(n.end), strand: n.strand === "-" ? "-" : "+", cn: Number.isFinite(Number(n.cn)) ? Number(n.cn) : null }));
    const junctions = (walk.junctions || []).filter((j) => nodes[j.from] && nodes[j.to]).map((j) => ({ ...j, closing: isClosing(j, nodes.length, walk.circular) }));
    return { key: row.key, row, nodes, junctions, cells: walk.cells || {}, measured: Array.isArray(walk.measured_cells) ? walk.measured_cells : null, circular: Boolean(walk.circular), source: "walks" };
  }
  return { key: row.key, row, nodes: nodesFromCoordinates(row.coordinates), junctions: [], cells: null, measured: null, circular: Boolean(row.circular), source: "coordinates" };
}

/** The circular walk's closing edge: last node back to the first (or a single node onto itself). */
export function isClosing(j, nNodes, circular = true) {
  if (!circular || !j || j.type === "REF") return false;
  return (j.from === nNodes - 1 && j.to === 0) || (nNodes === 1 && j.from === 0 && j.to === 0);
}

const CHR_RANK = (c) => {
  const s = chrOf(c).toUpperCase();
  if (/^\d+$/.test(s)) return Number(s);
  return { X: 23, Y: 24, M: 25, MT: 25 }[s] || 26;
};

/**
 * Regions of the shared axis: every walk node interval, padded (pad = max(minPad, padFrac x span)), merged per
 * chromosome when closer than mergeGap, in genome order. Each region gets a display width (bp, at least minFrac of the
 * total so tiny loci stay visible) and an offset on the concatenated axis (gap between regions).
 * Returns { regions: [{ chromosome, start, end, offset, width }], total }.
 */
export function concatRegions(walks = [], { padFrac = 0.05, minPad = 20000, mergeGap = 1e6, minFrac = 0.04, gapFrac = 0.012 } = {}) {
  const byChr = new Map();
  walks.forEach((w) =>
    (w?.nodes || []).forEach((n) => {
      if (!Number.isFinite(n.start) || !Number.isFinite(n.end)) return;
      const c = chrOf(n.chromosome);
      if (!byChr.has(c)) byChr.set(c, []);
      byChr.get(c).push([Math.min(n.start, n.end), Math.max(n.start, n.end)]);
    })
  );
  const merged = [];
  [...byChr.keys()]
    .sort((a, b) => CHR_RANK(a) - CHR_RANK(b) || a.localeCompare(b))
    .forEach((c) => {
      const iv = byChr.get(c).sort((a, b) => a[0] - b[0]);
      let cur = null;
      iv.forEach(([s, e]) => {
        if (cur && s - cur[1] <= mergeGap) cur[1] = Math.max(cur[1], e);
        else {
          if (cur) merged.push({ chromosome: c, start: cur[0], end: cur[1] });
          cur = [s, e];
        }
      });
      if (cur) merged.push({ chromosome: c, start: cur[0], end: cur[1] });
    });
  merged.forEach((r) => {
    const pad = Math.max(minPad, padFrac * (r.end - r.start));
    r.start = Math.max(0, Math.round(r.start - pad));
    r.end = Math.round(r.end + pad);
  });
  const lens = merged.map((r) => r.end - r.start);
  const sum = lens.reduce((a, b) => a + b, 0);
  const widths = lens.map((l) => Math.max(l, minFrac * sum));
  const wsum = widths.reduce((a, b) => a + b, 0);
  const gap = merged.length > 1 ? gapFrac * wsum : 0;
  let off = 0;
  const regions = merged.map((r, i) => {
    const out = { ...r, offset: off, width: widths[i] };
    off += widths[i] + gap;
    return out;
  });
  return { regions, total: regions.length ? off - gap : 0, gap };
}

/** Axis position (0..total) of a genomic position, or null when it is in no region. */
export function axisPos(regions, chromosome, pos) {
  const c = chrOf(chromosome);
  for (let i = 0; i < regions.length; i += 1) {
    const r = regions[i];
    if (r.chromosome === c && pos >= r.start && pos <= r.end) return r.offset + ((pos - r.start) / Math.max(1, r.end - r.start)) * r.width;
  }
  return null;
}

/** Genomic position under an axis position: { region, chromosome, pos } or null between regions. */
export function genomicAt(regions, u) {
  const r = regions.find((x) => u >= x.offset && u <= x.offset + x.width);
  if (!r) return null;
  return { region: r, chromosome: r.chromosome, pos: Math.round(r.start + ((u - r.offset) / r.width) * (r.end - r.start)) };
}

/** Zoom the view window [lo, hi] by `factor` (< 1 zooms in) around axis position `at`, clamped to [0, total]. */
export function zoomWindow([lo, hi], factor, at, total, minSpan = total / 2000) {
  const span = Math.min(total, Math.max(minSpan, (hi - lo) * factor));
  const f = hi > lo ? (at - lo) / (hi - lo) : 0.5;
  let nlo = at - f * span;
  nlo = Math.max(0, Math.min(total - span, nlo));
  return [nlo, nlo + span];
}

/** Pan the view window by `du` axis units, clamped. */
export function panWindow([lo, hi], du, total) {
  const span = hi - lo;
  const nlo = Math.max(0, Math.min(total - span, lo + du));
  return [nlo, nlo + span];
}

/**
 * Lane order and y positions: grouped by tumor (in `tumorOrder`, else alphabetical), then by first genomic position,
 * then by name; a gap between tumor groups. Returns { lanes: [{ walk, y, tumor }], height }.
 */
export function laneLayout(walks = [], { laneHeight = 34, groupGap = 10, tumorOrder = null } = {}) {
  const tRank = (t) => (tumorOrder ? (tumorOrder.indexOf(t) < 0 ? 1e6 : tumorOrder.indexOf(t)) : 0);
  const first = (w) => {
    const n = (w.nodes || []).slice().sort((a, b) => CHR_RANK(a.chromosome) - CHR_RANK(b.chromosome) || a.start - b.start)[0];
    return n ? CHR_RANK(n.chromosome) * 1e9 + n.start : Infinity;
  };
  const sorted = walks.slice().sort((a, b) => tRank(a.row?.tumor) - tRank(b.row?.tumor) || `${a.row?.tumor}`.localeCompare(`${b.row?.tumor}`) || first(a) - first(b) || `${a.row?.display_name}`.localeCompare(`${b.row?.display_name}`));
  let y = 0;
  let prev = null;
  const lanes = sorted.map((w) => {
    if (prev != null && w.row?.tumor !== prev) y += groupGap;
    prev = w.row?.tumor;
    const out = { walk: w, y, tumor: w.row?.tumor };
    y += laneHeight;
    return out;
  });
  return { lanes, height: y };
}

/** Color per tumor (sorted names) and per walk (selection order). */
export function stackColors(tumors = [], keys = []) {
  const tumor = Object.fromEntries([...new Set(tumors)].sort().map((t, i) => [t, TUMOR_PALETTE[i % TUMOR_PALETTE.length]]));
  const walk = Object.fromEntries(keys.map((k, i) => [k, WALK_PALETTE[i % WALK_PALETTE.length]]));
  return { tumor, walk };
}

/**
 * Cells of one tumor block in display order.
 *  cells     : measured cell ids (walks.json "cells", else union of the walks' carriers)
 *  treeOrder : leaf names of the tumor's tree (cells not on it go last, in input order)
 *  cladeOf   : id -> clade label (flat_clade_B) or null when the clade file is missing
 *  order     : "tree" | "clade" (clade blocks in order of their first cell on the tree, "unassigned" / "normal" last)
 *  sortBy    : optional (id) -> copies; cells sorted by it (descending) within the chosen order's blocks when order is
 *              "clade", over all cells when "tree"
 * Returns [{ id, clade }].
 */
export function orderCells(cells = [], { treeOrder = [], cladeOf = null, order = "tree", sortBy = null } = {}) {
  const rank = new Map();
  treeOrder.forEach((id, i) => {
    const k = idKey(id);
    if (!rank.has(k)) rank.set(k, i);
  });
  const base = cells.map((id, i) => ({ id, clade: cladeOf ? cladeOf(id) ?? "unassigned" : null, r: rank.has(idKey(id)) ? rank.get(idKey(id)) : 1e9 + i }));
  base.sort((a, b) => a.r - b.r);
  const tail = (c) => c === "unassigned" || c === "normal" || c == null;
  if (order === "clade" && cladeOf) {
    const firstAt = new Map();
    base.forEach((c, i) => !firstAt.has(c.clade) && firstAt.set(c.clade, i));
    const cRank = (c) => (tail(c) ? 1e9 + (c === "normal" ? 1 : 0) : firstAt.get(c));
    base.sort((a, b) => cRank(a.clade) - cRank(b.clade) || (sortBy ? (sortBy(b.id) || 0) - (sortBy(a.id) || 0) : 0) || a.r - b.r);
  } else if (sortBy) {
    base.sort((a, b) => (sortBy(b.id) || 0) - (sortBy(a.id) || 0) || a.r - b.r);
  }
  return base.map(({ id, clade }) => ({ id, clade }));
}

/** Runs of equal clade along ordered cells: [{ clade, from, to }] (to exclusive), for the clade color bar. */
export function cladeRuns(ordered = []) {
  const out = [];
  ordered.forEach((c, i) => {
    const last = out[out.length - 1];
    if (last && last.clade === c.clade) last.to = i + 1;
    else out.push({ clade: c.clade, from: i, to: i + 1 });
  });
  return out;
}

/** Copies of a walk in a cell (by id key), or 0. `index` = Map(idKey -> copies) from copiesIndex. */
export function copiesIndex(cells) {
  const m = new Map();
  Object.entries(cells || {}).forEach(([id, v]) => {
    const n = Number(v);
    if (Number.isFinite(n)) m.set(idKey(id), n);
  });
  return m;
}

/**
 * Co-carriage of every pair of walks within one tumor over the cells measured for both (carrier = copies >= minCn):
 * [{ a, b, n, both, either, onlyA, onlyB, share }] with share = both / either (null when no carrier).
 * walks: [{ key, copies: Map(idKey -> copies), measured: Set(idKey) | null }]; cells: the tumor's measured cell ids.
 */
export function coCarriage(walks = [], cells = [], minCn = 1) {
  const out = [];
  for (let i = 0; i < walks.length; i += 1) {
    for (let j = i + 1; j < walks.length; j += 1) {
      const A = walks[i];
      const B = walks[j];
      let n = 0;
      let both = 0;
      let onlyA = 0;
      let onlyB = 0;
      cells.forEach((id) => {
        const k = idKey(id);
        if ((A.measured && !A.measured.has(k)) || (B.measured && !B.measured.has(k))) return;
        n += 1;
        const a = (A.copies.get(k) || 0) >= minCn;
        const b = (B.copies.get(k) || 0) >= minCn;
        if (a && b) both += 1;
        else if (a) onlyA += 1;
        else if (b) onlyB += 1;
      });
      const either = both + onlyA + onlyB;
      out.push({ a: A.key, b: B.key, n, both, either, onlyA, onlyB, share: either ? both / either : null });
    }
  }
  return out;
}

// log color scale for copies: white (0) -> pale yellow -> orange -> red -> dark red (max)
const STOPS = [
  [0, [255, 247, 188]],
  [0.35, [254, 196, 79]],
  [0.65, [236, 112, 20]],
  [0.85, [204, 36, 29]],
  [1, [103, 0, 13]],
];

/** Fraction (0..1) of copies on a log1p scale up to `max`. */
export const logFrac = (v, max) => (v > 0 && max > 0 ? Math.min(1, Math.log1p(v) / Math.log1p(max)) : 0);

const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];

/**
 * Legend ticks of the log copies scale: 0, then 1-2-5 steps below max, then max itself (a step closer than 15% of the
 * scale width to max is dropped so labels do not collide). [{ v, f }] with f = position 0..1 on the scale.
 */
export function cnTicks(max) {
  if (!(max > 0)) return [{ v: 0, f: 0 }];
  const out = [{ v: 0, f: 0 }];
  NICE.forEach((v) => {
    if (v < max && 1 - logFrac(v, max) >= 0.15) out.push({ v, f: logFrac(v, max) });
  });
  out.push({ v: max, f: 1 });
  return out;
}

/**
 * Carrier summary of one walk over a report's measured cells: { measured, carriers, median, max } with median / max of
 * copies in carriers (copies >= minCn); null median / max when no carrier. copies: Map(idKey -> copies);
 * measured: Set(idKey) | null (null = every listed cell).
 */
export function carrierStats(copies, cells = [], measured = null, minCn = 1) {
  const vals = [];
  let n = 0;
  cells.forEach((id) => {
    const k = idKey(id);
    if (measured && !measured.has(k)) return;
    n += 1;
    const v = copies?.get(k) || 0;
    if (v >= minCn) vals.push(v);
  });
  vals.sort((a, b) => a - b);
  const m = vals.length;
  const median = m ? (m % 2 ? vals[(m - 1) / 2] : (vals[m / 2 - 1] + vals[m / 2]) / 2) : null;
  return { measured: n, carriers: m, median, max: m ? vals[m - 1] : null };
}

/** Text color readable on the copies fill of `v` (white on the dark end). */
export const copiesTextColor = (v, max) => (logFrac(v, max) > 0.62 ? "#ffffff" : "#1f1f1f");

/** Fill for `v` copies (log scale up to max); null for 0 / missing (drawn as background). */
export function copiesColor(v, max) {
  if (!(v > 0)) return null;
  const f = logFrac(v, max);
  let k = 1;
  while (k < STOPS.length - 1 && STOPS[k][0] < f) k += 1;
  const [f0, c0] = STOPS[k - 1];
  const [f1, c1] = STOPS[k];
  const t = f1 > f0 ? Math.max(0, Math.min(1, (f - f0) / (f1 - f0))) : 0;
  const c = c0.map((x, i) => Math.round(x + (c1[i] - x) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** "7:54.61-56.09 Mb" (0.01 Mb). */
export function fmtMb(chromosome, start, end) {
  const f = (x) => (x / 1e6).toFixed(2);
  return `${chrOf(chromosome)}:${f(start)}-${f(end)} Mb`;
}

/** Ticks (genomic positions) for a region's visible part [s, e] with about `n` ticks at 1-2-5 steps. */
export function regionTicks(s, e, n = 4) {
  const span = e - s;
  if (!(span > 0) || n < 1) return [];
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((x) => x >= raw) || 10 * p;
  const out = [];
  for (let v = Math.ceil(s / step) * step; v <= e; v += step) out.push(v);
  return out;
}

/** Genes overlapping the regions (coding only), drivers flagged: [{ gene, chromosome, start, end, driver }]. */
export function genesInRegions(spans = [], regions = [], driverSet = {}) {
  if (!spans?.length || !regions.length) return [];
  const out = [];
  spans.forEach((g) => {
    if (!g.coding) return;
    if (regions.some((r) => r.chromosome === g.chromosome && g.start <= r.end && g.end >= r.start)) out.push({ ...g, driver: Boolean(driverSet[g.gene]) });
  });
  return out;
}
