// Track toggles of the track browser (like the Single-Cell tab's "Cell tracks"): which per-graph tracks are drawn,
// kept in the URL (?tbtracks=), and whether each graph has the file a track needs. d3-free (jest).

export const URL_PARAM = "tbtracks";

/**
 * The toggles, in display order. file: the per-unit file the track reads (relative to the unit's folder);
 * extra: drawn as its own sub-row under the graph / coverage sub-rows (allelic CN, het SNPs, SNVs).
 * Junctions are the ALT edges of the graph file (arcs in the graph rows), not a file of their own.
 */
export const TRACK_TOGGLES = [
  { key: "graph", label: "Total CN (graph)", file: "complex.json" },
  { key: "cov", label: "Coverage", file: "coverage.arrow" },
  { key: "allelic", label: "Allelic CN", file: "allelic.json", extra: true, format: "json" },
  // brief 114: het-block allelic JaBbA version (same schema as allelic.json)
  { key: "allelichb", label: "Allelic CN (het-block JaBbA)", file: "allelic_hetblock.json", extra: true, format: "json" },
  { key: "hets", label: "Het SNPs", file: "hetsnps.arrow", extra: true, format: "arrow" },
  { key: "snv", label: "SNVs", file: "mutations.json", extra: true, format: "json" },
  { key: "jx", label: "Junctions", file: "complex.json" },
];
export const TRACK_KEYS = TRACK_TOGGLES.map((t) => t.key);
export const EXTRA_KEYS = TRACK_TOGGLES.filter((t) => t.extra).map((t) => t.key);
export const toggleOf = (key) => TRACK_TOGGLES.find((t) => t.key === key) || null;

/** Default toggle state: graph + junctions on, coverage as the report says (picker `coverage`), the rest off. */
export function defaultTracks({ coverage = true } = {}) {
  return { graph: true, cov: Boolean(coverage), allelic: false, allelichb: false, hets: false, snv: false, jx: true };
}

/** Toggle state from a URL search string (?tbtracks=graph,cov,...), else the defaults. "none" = every track off. */
export function readTracks(search, defaults = defaultTracks()) {
  let v = null;
  try {
    v = new URLSearchParams(search).get(URL_PARAM);
  } catch (e) {
    v = null;
  }
  if (v == null) return { ...defaults };
  const on = new Set(`${v}`.split(",").map((s) => s.trim()).filter(Boolean));
  return Object.fromEntries(TRACK_KEYS.map((k) => [k, on.has(k)]));
}

/** URL value of a toggle state, or null when it equals the defaults (the link stays short). */
export function writeTracks(state, defaults = defaultTracks()) {
  if (TRACK_KEYS.every((k) => Boolean(state[k]) === Boolean(defaults[k]))) return null;
  const on = TRACK_KEYS.filter((k) => state[k]);
  return on.length ? on.join(",") : "none";
}

/**
 * Availability of a track's file over the shown units: { have, missing, unknown, of }. statusOf: a function
 * (fileKey, unitId) -> "ok" | "missing" | "error" | "loading" | undefined, or a Map / object keyed `${fileKey}:${unit}`.
 * Junctions follow the graph file.
 */
export function availability(statusOf, unitIds, key) {
  const fileKey = key === "jx" ? "graph" : key;
  const get = (id) =>
    typeof statusOf === "function" ? statusOf(fileKey, id) : statusOf instanceof Map ? statusOf.get(`${fileKey}:${id}`) : statusOf?.[`${fileKey}:${id}`];
  let have = 0;
  let missing = 0;
  let unknown = 0;
  (unitIds || []).forEach((id) => {
    const s = get(id);
    if (s === "ok") have += 1;
    else if (s === "missing" || s === "error") missing += 1;
    else unknown += 1;
  });
  return { have, missing, unknown, of: (unitIds || []).length };
}

/** Short label of an availability: "16/16", "9/16", "not available (no file)", "checking". */
export function availabilityLabel(a) {
  if (!a || !a.of) return "";
  if (a.unknown === a.of) return "checking";
  if (a.have === 0 && a.unknown === 0) return "not available (no file)";
  return `${a.have}/${a.of}${a.unknown ? " …" : ""}`;
}

/** A toggle is greyed out (disabled) when no shown unit has its file (all checked). */
export const toggleDisabled = (a) => Boolean(a && a.of > 0 && a.have === 0 && a.unknown === 0);

/**
 * Heights of the extra sub-rows of a unit row: [{ key, h }] for the extra tracks switched on.
 * Het SNPs / SNVs get 80% of the base height (at least 18 px).
 */
export function extraHeights(tracks, base, overrides = {}) {
  return EXTRA_KEYS.filter((k) => tracks?.[k]).map((k) => {
    const h = overrides[k] ?? (k === "allelic" || k === "allelichb" ? base : Math.max(18, Math.round(base * 0.8)));
    return { key: k, h: Math.max(12, Math.min(200, Math.round(h))) };
  });
}

/** A gGnome.js graph without its ALT edges (junctions off): cached per graph object. */
const noAltCache = new WeakMap();
export function withoutJunctions(graph) {
  if (!graph || typeof graph !== "object") return graph;
  if (!noAltCache.has(graph)) noAltCache.set(graph, { ...graph, connections: (graph.connections || []).filter((c) => c.type !== "ALT") });
  return noAltCache.get(graph);
}

/**
 * Het SNP points of an arrow table (x = genome-wide position, y = allele read count, color = major red / minor blue)
 * scaled to CN with the unit's hets slope / intercept when known: { x, y, color, inCn }.
 */
export function hetsPoints(x, y, color, slope, intercept = 0) {
  const s = Number(slope);
  const inCn = Number.isFinite(s) && s > 0;
  const b = Number.isFinite(Number(intercept)) ? Number(intercept) : 0;
  const out = new Float32Array(y.length);
  for (let i = 0; i < y.length; i += 1) out[i] = inCn ? y[i] * s + b : y[i];
  return { x, y: out, color, inCn };
}
