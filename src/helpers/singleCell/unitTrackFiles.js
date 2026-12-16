// Brief 102: which track files a unit (pseudobulk graph folder) has, and the 1 kb coverage shown on zoom.
// Pure helpers (tested) plus a small cached HEAD probe.

/** The file behind each pseudobulk track option (the same files a cell's tracks use). */
export const UNIT_TRACK_FILES = {
  coverage: "coverage.arrow",
  coverage1kb: "coverage_1kb.arrow",
  allelic: "allelic.json",
  // brief 114: a second allelic CN version (het-block allelic JaBbA: gGnome balance(phased = TRUE)), same schema as allelic.json
  allelicHetblock: "allelic_hetblock.json",
  hetsnps: "hetsnps.arrow",
  hetblocks: "hetblocks.json",
  mutations: "mutations.json",
};

/** Window span (bp, all shown windows together) at or below which a pseudobulk's 1 kb coverage replaces the 100 kb display copy. */
export const ZOOM_1KB_BP = 20e6;

/** Total bp of the shown windows ([[start, end], ...] in genome coordinates); Infinity when unknown. */
export function domainsSpan(domains) {
  if (!domains || !domains.length) return Infinity;
  return domains.reduce((t, d) => t + Math.max(0, Number(d[1]) - Number(d[0])), 0);
}

/**
 * Reasons a pseudobulk's track options are unavailable ({ track: reason }), from the probe of its files
 * (`files`: { filename: true | false | undefined while probing }) and the group record. Total CN is the graph itself.
 */
export function unitTrackUnavailable(files = {}, group = {}) {
  const out = {};
  if (!group.graph) out.total = "no pseudobulk graph";
  if (!group.coverage && files[UNIT_TRACK_FILES.coverage] !== true) out.coverage = "no coverage.arrow for this pseudobulk";
  const missing = (file, reason) => (files[file] === false ? reason : files[file] === undefined ? "checking files…" : null);
  const allelic =
    files[UNIT_TRACK_FILES.allelic] === true || files[UNIT_TRACK_FILES.allelicHetblock] === true
      ? null
      : files[UNIT_TRACK_FILES.allelic] === false && files[UNIT_TRACK_FILES.allelicHetblock] === false
      ? "no allelic CN (allelic.json or allelic_hetblock.json) for this pseudobulk yet"
      : "checking files…";
  if (allelic) out.allelic = allelic;
  const hets = files[UNIT_TRACK_FILES.hetsnps] === true || files[UNIT_TRACK_FILES.hetblocks] === true ? null : missing(UNIT_TRACK_FILES.hetsnps, "no het SNP pileup (hetsnps.arrow) for this pseudobulk yet");
  if (hets) out.hetsnps = hets;
  const snvs = missing(UNIT_TRACK_FILES.mutations, "no group-level SNV calls (mutations.json) for this pseudobulk");
  if (snvs) out.mutations = snvs;
  return out;
}

/**
 * The allelic CN versions a unit can show (brief 114): "bb" = allelic.json (beta-binomial minor fraction x node CN),
 * "hetblock" = allelic_hetblock.json (het-block allelic JaBbA). Beta-binomial first when both exist.
 */
export const ALLELIC_MODES = ["bb", "hetblock"];
export const ALLELIC_MODE_LABELS = { bb: "beta-binomial", hetblock: "allelic (het-block JaBbA)" };
export function unitAllelicModes(files = {}) {
  const modes = [];
  if (files[UNIT_TRACK_FILES.allelic]) modes.push("bb");
  if (files[UNIT_TRACK_FILES.allelicHetblock]) modes.push("hetblock");
  return modes.length ? modes : ["bb"];
}

/**
 * The version-menu label of an allelic CN version, read from the version's own file (brief 151, DATAC-D39 follow-up).
 * `json` is that version's allelic*.json (null while loading or when unreadable). Returns { label, title }:
 *  - an explicit top-level `version_label` (or `settings.version_label`) wins;
 *  - otherwise, when the intervals' metadata carry a solver gap (`mip_gap`) and a CPLEX status that is not optimal
 *    (anything but 101 / 102), the label adds "gap x.x%, not proven optimal" and `title` is the file's own label;
 *  - otherwise the fixed ALLELIC_MODE_LABELS label (unchanged for every version without such metadata).
 */
const OPTIMAL_CPLEX = new Set(["101", "102"]);
/** "gap x.x%, not proven optimal" when an allelic*.json's interval metadata say the solve stopped short of optimal; else null. */
export function allelicGapNote(json) {
  if (!json || typeof json !== "object") return null;
  const md = (Array.isArray(json.intervals) ? json.intervals : []).find((iv) => iv && iv.metadata && iv.metadata.mip_gap != null)?.metadata;
  if (!md) return null;
  const gap = Number(md.mip_gap);
  const status = String(md.cplex_status ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!Number.isFinite(gap) || !status.length || status.every((x) => OPTIMAL_CPLEX.has(x))) return null;
  return { note: `gap ${(100 * gap).toFixed(1)}%, not proven optimal`, title: typeof md.label === "string" ? md.label : null };
}
export function allelicModeLabel(mode, json) {
  const base = ALLELIC_MODE_LABELS[mode] || mode;
  if (!json || typeof json !== "object") return { label: base, title: null };
  const explicit = json.version_label ?? json.settings?.version_label;
  if (typeof explicit === "string" && explicit.trim()) return { label: explicit.trim(), title: null };
  const g = allelicGapNote(json);
  return g ? { label: `${base} · ${g.note}`, title: g.title } : { label: base, title: null };
}

/** The loader track key of an allelic mode ("allelic" reads allelic.json, "allelic_hetblock" reads allelic_hetblock.json). */
export const allelicTrack = (mode) => (mode === "hetblock" ? "allelic_hetblock" : "allelic");

/** The het-SNP modes a unit can show: SNP points need hetsnps.arrow, blocks need hetblocks.json. */
export function unitHetModes(files = {}) {
  const modes = [];
  if (files[UNIT_TRACK_FILES.hetsnps]) modes.push("snps");
  if (files[UNIT_TRACK_FILES.hetblocks]) modes.push("blocks");
  return modes.length ? modes : ["snps"];
}

/**
 * Decoded coverage columns (typed arrays: x Float64, y and color as stored) cut to the shown windows (plus `pad` of
 * each window's width on both sides), in the scatter shape TrackPlot draws. Keeps the decode out of the hot path:
 * the whole-genome 1 kb arrays are decoded once; panning only re-slices.
 */
export function sliceCoverage(cols, domains, pad = 0.25) {
  const { x, y, color } = cols;
  const wins = (domains || []).map((d) => {
    const w = Number(d[1]) - Number(d[0]);
    return [Number(d[0]) - w * pad, Number(d[1]) + w * pad];
  });
  const keep = [];
  for (let i = 0; i < x.length; i += 1) {
    const v = x[i];
    for (let k = 0; k < wins.length; k += 1) {
      if (v >= wins[k][0] && v <= wins[k][1]) {
        keep.push(i);
        break;
      }
    }
  }
  const n = keep.length;
  const dataPointsX = new Array(n);
  const dataPointsXHigh = new Array(n);
  const dataPointsXLow = new Array(n);
  const dataPointsY1 = new Array(n);
  const dataPointsColor = new Array(n);
  for (let j = 0; j < n; j += 1) {
    const i = keep[j];
    const v = Number(x[i]);
    const hi = Math.fround(v);
    dataPointsX[j] = v;
    dataPointsXHigh[j] = hi;
    dataPointsXLow[j] = v - hi;
    dataPointsY1[j] = Number(y[i]);
    dataPointsColor[j] = color ? color[i] : 0;
  }
  return { dataPointsX, dataPointsXHigh, dataPointsXLow, dataPointsY1, dataPointsY2: dataPointsY1, dataPointsColor, hasFit: true };
}

const probeCache = new Map();
/** true when `url` exists (HEAD 2xx, not an HTML fallback page), false when not; cached per URL. */
export function probeFile(url) {
  if (!probeCache.has(url)) {
    const p = (typeof fetch === "function" ? fetch(url, { method: "HEAD" }) : Promise.reject(new Error("no fetch")))
      .then((r) => r.ok && !/text\/html/i.test(r.headers.get("content-type") || ""))
      .catch(() => false);
    probeCache.set(url, p);
  }
  return probeCache.get(url);
}
