// gos-track-spec (docs/track_spec.md): build, validate and resolve the JSON view spec shared with gCells / gTrack.
import { formatLocus, parseLocus } from "./locus";
import { resolveUnitFolder } from "../unitSource";
import { normalizationOf, normalizationShortOf } from "../../coverageNormalization";

export const SPEC_NAME = "gos-track-spec";
export const SPEC_VERSION = "0.5";
export const KNOWN_TYPES = ["coverage", "graph", "reads", "genes", "junctions", "snv_reads", "signature", "hic"];
export const RESERVED_TYPES = ["junction_support", "walks", "cn_heatmap", "cn_correlation_1d", "cn_correlation_2d", "atac", "segments", "peaks"];

/** The default M1 tracks over the interim gOS per-cell files (coverage.arrow, complex.json, pooled junction slices). */
export function interimTracks() {
  return [
    { id: "genes", type: "genes", title: "Genes", url: "genes/{genome}.arrow", format: "gos-genes-arrow", height: 34 },
    { id: "jx", type: "junctions", title: "Junctions (cells)", url: "{dataPath}{patient}/junctions_table.json", format: "gos-sc-junctions-table", y: { field: "n_cells_tumour" }, min: { n_cells_tumour: 10 }, height: 60 },
    { id: "graph", type: "graph", title: "Genome graph", per_unit: true, url: "{dataPath}{unit}/complex.json", format: "gggnome-json", y: { field: "cn", max: "auto" }, height: 34 },
    { id: "cov", type: "coverage", title: "Coverage", per_unit: true, url: "{dataPath}{unit}/coverage.arrow", format: "arrow", value: "cn", y: { max: "auto" }, axes: { left: "cn", right: "expected_depth" }, height: 34 },
    { id: "reads", type: "reads", title: "Reads", url: "{dataPath}{patient}/slices/junctions.dna.bam", format: "bam", read_group: "unit", fallback_url: "{dataPath}{unit}/reads.bam", window: 300, max_units: 6, target: "junction", group_by: "unit" },
  ];
}

/** Units of a patient from the gOS cell records (state.SingleCell.cells), in row order (tree leaf order first). */
export function unitsFromCells(cells, order = [], cloneColors = {}) {
  const byId = new Map((cells || []).map((c) => [c.cell_id, c]));
  // reports that combine several samples (e.g. GBM39 + GBM39-ER): groups are per sample, so "cluster 0" of one sample
  // never pools with "cluster 0" of another
  const multiSample = new Set((cells || []).map((c) => c.sample).filter((x) => x != null && x !== "")).size > 1;
  const ids = (order && order.length ? order : (cells || []).map((c) => c.cell_id)).filter((id) => byId.has(id));
  const list = ids.map((id) => {
    const c = byId.get(id);
    const purity = Number(c.qc_purity);
    return {
      id,
      label: c.label || id,
      group: multiSample && c.sample && c.clone_id != null ? `${c.sample} · ${c.clone_id}` : c.clone_id ?? null,
      sample: c.sample ?? null,
      purity: purity > 0 && purity <= 1 ? purity : 1,
      ploidy: Number(c.ploidy) > 0 ? Number(c.ploidy) : null,
      mean_depth: Number(c.qc_depth) > 0 ? Number(c.qc_depth) : null,
      normal: c.normal === true || c.clone_id === "Normal",
      // coverage normalization flag (helpers/coverageNormalization.js), only when the record carries one
      ...(normalizationOf(c) ? { normalization: normalizationOf(c), normalization_short: normalizationShortOf(c) } : {}),
      // het SNP read counts -> CN (the unit's hets fit), for the Het SNPs track
      ...(Number.isFinite(Number(c.hets_slope)) && Number(c.hets_slope) > 0 ? { hets_slope: Number(c.hets_slope), hets_intercept: Number(c.hets_intercept) || 0 } : {}),
    };
  });
  const groups = {};
  list.forEach((u) => {
    if (u.group != null && !groups[u.group]) groups[u.group] = { color: cloneColors[u.group] || cloneColors[byId.get(u.id)?.clone_id] || null };
  });
  return { kind: "cell", tree: "tree.nwk", order: "tree", list, groups };
}

/** A spec for the current view (export, or the default view of a patient). */
export function buildSpec({ id, title, genome = "hg38", patient, windows, units, tracks = interimTracks(), selection = null, provenance = {} }) {
  return {
    spec: SPEC_NAME,
    version: SPEC_VERSION,
    id: id || `${patient}_view`,
    title: title || `${patient} track view`,
    genome,
    patient,
    loci: formatLocus(windows).split(" | "),
    units,
    tracks,
    ...(selection ? { selection } : {}),
    provenance: { tool: "gOS track browser", created: new Date().toISOString().slice(0, 19), ...provenance },
  };
}

/** Problems with a spec: [] when it can be drawn. Unknown fields are ignored; unknown track types are reported. */
export function validateSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== "object") return ["not a JSON object"];
  if (spec.spec !== SPEC_NAME) errors.push(`spec must be "${SPEC_NAME}"`);
  const major = `${spec.version || ""}`.split(".")[0];
  if (major !== SPEC_VERSION.split(".")[0]) errors.push(`version ${spec.version} is not readable by ${SPEC_VERSION}`);
  if (!Array.isArray(spec.loci) || !spec.loci.length) errors.push("loci must be a non-empty array");
  else {
    const { errors: bad } = parseLocus(spec.loci.join("|"));
    if (bad.length) errors.push(`unparseable loci: ${bad.join(", ")}`);
  }
  if (!Array.isArray(spec.tracks)) errors.push("tracks must be an array");
  else
    spec.tracks.forEach((t, i) => {
      if (!t || !t.id) errors.push(`track ${i} has no id`);
      else if (!KNOWN_TYPES.includes(t.type) && !RESERVED_TYPES.includes(t.type)) errors.push(`track ${t.id}: unknown type ${t.type}`);
      if (t && t.per_unit && !`${t.url || ""}`.includes("{unit}")) errors.push(`track ${t.id}: per_unit url needs {unit}`);
    });
  if (spec.tracks?.some((t) => t?.per_unit) && !Array.isArray(spec.units?.list)) errors.push("per-unit tracks need units.list");
  return errors;
}

/** Fill {dataPath} {patient} {unit} {genome} in a track url; relative urls resolve against base (the spec's own URL). */
export function resolveUrl(template, { dataPath = "", patient = "", unit = "", genome = "hg38", base = null } = {}) {
  const u = `${template || ""}`
    .replace(/\{dataPath\}/g, dataPath)
    .replace(/\{patient\}/g, patient)
    .replace(/\{unit\}/g, resolveUnitFolder(unit) ?? "")
    .replace(/\{genome\}/g, genome);
  if (!base || /^([a-z]+:)?\/\//i.test(u) || u.startsWith("/") || `${template || ""}`.startsWith("{dataPath}")) return u;
  return `${base.replace(/[^/]*$/, "")}${u}`;
}

/** Units kept by a selection (ids or groups); all units when the selection is empty. */
export function selectUnits(list, selection) {
  const ids = new Set(selection?.units || []);
  const groups = new Set(selection?.clades || []);
  if (!ids.size && !groups.size) return list;
  return list.filter((u) => ids.has(u.id) || (u.group != null && groups.has(u.group)));
}

/** Spec files offered as view presets for a patient: .json links in a directory listing that start with `<patient>_`. */
export function specFilesFromListing(html, patient) {
  if (!patient || typeof html !== "string") return [];
  const out = new Set();
  const re = /href="([^"?/]+\.json)"/g;
  let m = re.exec(html);
  while (m) {
    const f = decodeURIComponent(m[1]);
    if (f.startsWith(`${patient}_`)) out.add(f);
    m = re.exec(html);
  }
  return [...out].sort();
}

/** The specs/ folder next to a dataset's data/ folder (where view presets live). */
export const specsDirOf = (dataPath) => `${dataPath || ""}`.replace(/data\/?$/, "specs/");
