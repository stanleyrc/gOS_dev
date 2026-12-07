// CN heatmap view of the graph picker (brief 37): the picked graphs as rows of the Single-Cell CN heatmap, the view
// switch of the Track browser tab (?tbview=), and the locus shared between the heatmap (gOS domains, places) and the
// track browser (windows). d3-free (jest).
import { placesToWindow, windowToPlaces } from "./locus";
import { normalizationOf, normalizationShortOf, withNormalization } from "../../coverageNormalization";

export const VIEW_PARAM = "tbview";
export const VIEWS = [
  { value: "both", label: "heatmap + tracks" },
  { value: "heatmap", label: "CN heatmap" },
  { value: "tracks", label: "tracks" },
];
const VIEW_VALUES = VIEWS.map((v) => v.value);
export const DEFAULT_VIEW = "both";
/** Marker unit id that matches no row (an empty pick shows no rows, not every row). */
export const NO_ROWS = "__no_graph_picked__";

/** View from a URL search string (default "both"). */
export function readView(search, fallback = DEFAULT_VIEW) {
  try {
    const v = new URLSearchParams(search).get(VIEW_PARAM);
    return VIEW_VALUES.includes(v) ? v : fallback;
  } catch (e) {
    return fallback;
  }
}
export const showsHeatmap = (view) => view === "heatmap" || view === "both";
export const showsTracks = (view) => view === "tracks" || view === "both";

/**
 * The heatmap's "show only" list for a pick: { patient, cells } (layout.isolateCells), or null to show every row
 * (no pick = all graphs). An empty pick isolates a marker id so the heatmap shows no rows.
 */
export function isolateForPick(patient, pickedIds, pickIsNull) {
  if (!patient) return null;
  if (pickIsNull) return null;
  return { patient: `${patient}`, cells: pickedIds.length ? pickedIds.map(String) : [NO_ROWS], source: "graph_picker" };
}

/** Same isolate lists (patient and the same ids in the same order). */
export function sameIsolate(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return `${a.patient}` === `${b.patient}` && (a.cells || []).join("|") === (b.cells || []).join("|");
}

/** Track browser windows -> gOS domains (places), dropping windows on unknown chromosomes. */
export const windowsToDomains = (chromoBins, windows) => (windows || []).map((w) => windowToPlaces(chromoBins, w)).filter(Boolean);

/**
 * gOS domains -> track browser windows when every domain lies on one chromosome (the track browser draws one
 * chromosome per window); null otherwise (e.g. the genome-wide heatmap: the track browser keeps its locus).
 */
export function domainsToWindows(chromoBins, domains) {
  if (!Array.isArray(domains) || !domains.length) return null;
  const out = [];
  for (let i = 0; i < domains.length; i += 1) {
    const d = domains[i];
    if (!Array.isArray(d) || d.length < 2) return null;
    const w = placesToWindow(chromoBins, d);
    if (!w) return null;
    const b = chromoBins?.[w.chrom] || chromoBins?.[`chr${w.chrom}`];
    if (!b || d[1] > b.startPlace + b.endPoint + 1) return null; // spans into the next chromosome
    out.push(w);
  }
  return out;
}

/** Domains equal within `tol` places (rounding of window <-> place conversions). */
export function sameDomains(a, b, tol = 2) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((d, i) => Math.abs(d[0] - b[i][0]) <= tol && Math.abs(d[1] - b[i][1]) <= tol);
}

/**
 * Row label of a graph in the heatmap: its label (else id) and ploidy ("WGS 2D6 · ψ 1.50"); with showNormalization
 * (rows that differ in coverage normalization) the label carries it in brackets ("PB all [ratio (old)] · ψ 1.46").
 */
export function rowLabel(cell, id, showNormalization = false) {
  const base = cell?.label != null && `${cell.label}` !== "" ? `${cell.label}` : `${id ?? cell?.cell_id ?? ""}`;
  const name = showNormalization ? withNormalization(base, normalizationOf(cell), normalizationShortOf(cell)) : base;
  const p = Number(cell?.ploidy);
  return Number.isFinite(p) && p > 0 ? `${name} · ψ ${p.toFixed(2)}` : name;
}

/**
 * Bands of consecutive rows sharing a value (e.g. the graph type), for separators and the type labels:
 * [{ value, start, end }] (end inclusive), in row order.
 */
export function rowBands(order, valueOf) {
  const out = [];
  (order || []).forEach((id, k) => {
    const v = valueOf(id);
    const last = out[out.length - 1];
    if (last && last.value === v) last.end = k;
    else out.push({ value: v, start: k, end: k });
  });
  return out;
}

/** Types with their graph counts in display order, for "show all of a type": [{ type, n, key }]. */
export function typeCounts(tree) {
  return (tree || []).map((t) => ({ type: `${t.value}`.replace(/^t:/, ""), key: t.value, n: Number(`${t.title}`.match(/\((\d+)\)\s*$/)?.[1] ?? 0) }));
}

/**
 * Toggle a whole type in a pick: adds "t:<type>" (and drops the type's single graphs / groups, now covered), or
 * removes it when the type is fully shown. members: the type's own keys (its groups "g:" and graphs "u:").
 * pick null (= all) counts as every type ticked.
 */
export function toggleType(pick, typeKey, members, allTypeKeys) {
  const cur = pick == null ? [...allTypeKeys] : [...pick];
  const memberSet = new Set(members);
  if (cur.includes(typeKey)) return cur.filter((k) => k !== typeKey && !memberSet.has(k));
  return [...cur.filter((k) => !memberSet.has(k)), typeKey];
}
