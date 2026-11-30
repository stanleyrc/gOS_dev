// d3-free: the paper's final clades (clades_final.json, srctools fo_clade_hierarchy_261130/fp2_export_gos.py) on the Single-Cell tree.
//  * clade = node of the paper tree with TBE >= 0.9, >= 5 tumor cells and >= 5 stem SNVs; clades nest (level 1 = in no other clade).
//  * partition = "top clades split once" (one group per tumor cell; "<clade>_rest" = cells of a clade in none of its split children).
//  * lineage = event-defined group (Figs 4-5 and other named lineages); a lineage need not be a clade (monophyletic flag).
// The file also names the paper tree (trees/<name>.nwk) the clades were called on; withPaperTree() offers it as a drawable tree.

// One label per cell (clades_final.json schema 2, srctools fs_flat_clades_261130/s3_export_gos.py):
//  * clade        = smallest paper clade holding the cell if it is terminal, else "unassigned"
//  * lineage_main = the cell's event-defined lineage (one)
//  * flat_clade_B / flat_clade_A = the collaborator's flat clade rule (paper support / his settings)
// partition / deepest / lineage (all lineages) are the older nested-clade labels (schema 1).
export const CF_FIELDS = {
  clade: "Clade (paper)",
  flat_clade_B: "Flat clade B",
  flat_clade_A: "Flat clade A",
  lineage_main: "Lineage",
  partition: "Clade group (partition)",
  deepest: "Deepest clade",
  lineage: "Lineages (all)",
};
export const CF_FIELD_NAMES = new Set(Object.values(CF_FIELDS));
export const CF_COLOR_BY = ["flat_clade_A", "flat_clade_B", "clade", "lineage_main", "partition", "deepest", "none"];
export const CF_COLOR_BY_LABEL = {
  flat_clade_A: "Clades (collaborator rule)",
  flat_clade_B: "Flat clades B (TBE ≥ 0.9)",
  clade: "Smallest paper clade (terminal)",
  lineage_main: "Lineage",
  partition: "Old: clade group (partition)",
  deepest: "Old: deepest clade",
  none: "No clade strip",
};
export const FLAT_KEYS = ["clade", "lineage_main", "flat_clade_B", "flat_clade_A"];
export const NA_TREE = "not available (not on the paper tree)";
export const MIN_STEM_OPTIONS = [5, 10, 25, 50];

// stem length bins (SNVs) and their fill, light to dark (fo final icicle)
export const STEM_BINS = [
  { min: 5, label: "5–9" },
  { min: 10, label: "10–24" },
  { min: 25, label: "25–49" },
  { min: 50, label: "50–99" },
  { min: 100, label: "100–249" },
  { min: 250, label: "≥ 250" },
];
export const STEM_COLORS = ["#c6dbef", "#9ecae1", "#6baed6", "#3182bd", "#08519c", "#08306b"];
const UNASSIGNED = "#cfcfcf";
// clade palette of the paper figure (12 colors, assigned in tree order top to bottom, cycling)
export const CLADE_PALETTE = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf", "#bcbd22", "#393b79", "#e6550d", "#31a354"];
const NOT_ON_TREE = "#f0f0f0";
const LINEAGE_PALETTE = ["#1b7837", "#762a83", "#b35806", "#2166ac", "#c51b7d", "#35978f", "#8c510a", "#4d4d4d"];

/** True for a usable clades_final.json document. */
export function isCladesFinal(doc) {
  return Boolean(doc && Array.isArray(doc.clades) && doc.cells && typeof doc.cells === "object");
}

/** Stem-bin index (0..5) of a stem length; -1 below 5 SNVs. */
export function stemBin(stem) {
  const s = Number(stem);
  if (!Number.isFinite(s) || s < STEM_BINS[0].min) return -1;
  let k = 0;
  STEM_BINS.forEach((b, i) => {
    if (s >= b.min) k = i;
  });
  return k;
}

export function stemColor(stem) {
  const k = stemBin(stem);
  return k < 0 ? null : STEM_COLORS[k];
}

/**
 * trees/index.json entries plus the paper tree of clades_final.json, made the default drawn tree
 * (other entries lose `default`). Without an index, the pipeline tree ("gos") is listed first so it stays selectable.
 */
export function withPaperTree(index, doc) {
  const entry = isCladesFinal(doc) && doc.tree && doc.tree.name ? doc.tree : null;
  if (!entry) return index;
  const list = Array.isArray(index) ? index.filter((t) => t && t.name !== entry.name).map((t) => (t.default ? { ...t, default: false } : t)) : [];
  if (!list.some((t) => t.name === "gos")) list.unshift({ name: "gos", label: "Pipeline tree", short_label: "Pipeline tree" });
  return [...list, { ...entry, drawable: true, default: true }];
}

/** Lineage text for the strip: patient prefix dropped ("BWH70 Clade 2 lineage" -> "Clade 2 lineage"), combinations joined with " + ". */
export function lineageText(value, patient = "") {
  if (!value) return null;
  const strip = (s) => (patient && s.startsWith(`${patient} `) ? s.slice(patient.length + 1) : s);
  return `${value}`.split("; ").filter(Boolean).map(strip).join(" + ");
}

/** True when the file carries the one-label-per-cell fields (schema 2). */
export function hasFlatLabels(doc) {
  return isCladesFinal(doc) && Object.values(doc.cells).some((r) => r && r.clade !== undefined);
}

/** cells + the final-clade fields (cells absent from the file are left without them: blank strip, never a made-up label). */
export function withCladeFinalFields(cells, doc) {
  if (!isCladesFinal(doc)) return cells;
  return cells.map((c) => {
    const r = doc.cells[c.cell_id];
    if (!r) return c;
    const extra = { [CF_FIELDS.partition]: r.partition || "unassigned", [CF_FIELDS.deepest]: r.deepest || "tumor root (no clade)" };
    const lin = lineageText(r.lineage, doc.patient);
    if (lin) extra[CF_FIELDS.lineage] = lin;
    if (r.clade !== undefined) extra[CF_FIELDS.clade] = r.clade || "unassigned";
    ["flat_clade_B", "flat_clade_A"].forEach((k) => {
      if (r[k] !== undefined) extra[CF_FIELDS[k]] = r[k] || "unassigned";
    });
    const main = lineageText(r.lineage_main, doc.patient);
    if (main) extra[CF_FIELDS.lineage_main] = main;
    return { ...c, ...extra };
  });
}

/** Effective view settings from the layout: one flat label strip (+ lineage strip) by default; nested clades only when switched on. */
export function cfSettings(layout = {}, doc = null) {
  const flat = hasFlatLabels(doc);
  const nested = Boolean(layout.cfNested);
  const colorBy = CF_COLOR_BY.includes(layout.cfColorBy) ? layout.cfColorBy : flat ? "flat_clade_A" : "partition";
  return {
    nested,
    treeColor: layout.cfTreeColor !== false && colorBy !== "none",
    overlay: nested && layout.cfOverlay !== false,
    icicle: nested && layout.cfIcicle !== false,
    lineages: nested && layout.cfLineages !== false,
    level: layout.cfLevel ?? "all",
    minStem: layout.cfMinStem ?? 5,
    colorBy,
    picked: layout.cfPicked || null,
  };
}

/** Annotation strips for the final clades: the color-by field, then the lineage strip (unless lineage is the color-by field). */
export function cfStripFields(doc, colorBy) {
  if (!isCladesFinal(doc)) return [];
  const out = colorBy && colorBy !== "none" && CF_FIELDS[colorBy] ? [CF_FIELDS[colorBy]] : [];
  const anyLineage = Object.values(doc.cells).some((r) => r && r.lineage_main);
  if (anyLineage && colorBy !== "lineage_main") out.push(CF_FIELDS.lineage_main);
  return out;
}

/** Groups of a per-cell label key (clade / lineage_main / flat_clade_B / flat_clade_A / partition / deepest), from flat_groups or counted. */
export function flatGroups(doc, key) {
  if (!isCladesFinal(doc)) return [];
  if (Array.isArray(doc.flat_groups?.[key])) return doc.flat_groups[key];
  const n = new Map();
  Object.values(doc.cells).forEach((r) => {
    const v = r?.[key];
    if (v) n.set(v, (n.get(v) || 0) + 1);
  });
  return [...n.entries()].map(([id, cells]) => ({ id, cells, cells_in_report: cells })).sort((a, b) => b.cells - a.cells || (a.id < b.id ? -1 : 1));
}

/** Cells (in the given row order) whose label `key` equals `id`. */
export function groupMembers(doc, key, id, order) {
  if (!isCladesFinal(doc) || id == null) return [];
  return order.filter((c) => doc.cells[c]?.[key] === id);
}

/** Short group label: patient prefix dropped ("P1_K1.2" -> "K1.2", "P1 X lineage" -> "X lineage"). */
export function shortGroup(id, patient = "") {
  if (!id || !patient) return id || "";
  if (id.startsWith(`${patient}_`) || id.startsWith(`${patient} `)) return id.slice(patient.length + 1);
  return id;
}

/** Picker option label of a flat group. */
export function groupOptionLabel(g, patient = "") {
  const bits = [shortGroup(g.id, patient), `${g.cells} cells`];
  if (g.tbe != null) bits.push(`TBE ${Number(g.tbe).toFixed(2)}${Number(g.tbe) < 0.9 ? " (low)" : ""}`);
  if (g.stem_snvs != null) bits.push(`${Math.round(g.stem_snvs)} stem SNVs`);
  return bits.join(" · ");
}

/** Strip value of a group id for a label key (the lineage strip drops the patient prefix, as lineageText). */
export function stripValue(key, id, patient = "") {
  return key === "lineage_main" || key === "lineage" ? lineageText(id, patient) : id;
}

/**
 * Colors for a final-clade field, the ONE map shared by the tree, the strip, the CN heat map and the RNA panels (call it with
 * the store's cells and full tree order): groups get CLADE_PALETTE colors in tree (row) order so neighbors differ; "unassigned" grey,
 * "not available (not on the paper tree)" near-white, "_rest" groups a pale grey-blue. The lineage strip uses its own palette.
 */
export function cladeFieldColors(cells, field, order = [], lowSupport = null) {
  const byId = new Map(cells.map((c) => [c.cell_id, c]));
  const seen = [];
  const add = (v) => {
    if (v != null && v !== "" && !seen.includes(`${v}`)) seen.push(`${v}`);
  };
  order.forEach((id) => add(byId.get(id)?.[field]));
  cells.forEach((c) => add(c[field]));
  const palette = field === CF_FIELDS.lineage_main || field === CF_FIELDS.lineage ? LINEAGE_PALETTE : CLADE_PALETTE;
  const out = {};
  let k = 0;
  seen.forEach((v) => {
    if (v === "unassigned" || v === "tumor root (no clade)") out[v] = UNASSIGNED;
    else if (v === NA_TREE) out[v] = NOT_ON_TREE;
    else if (v.endsWith("_rest")) out[v] = "#b8c4d6";
    else {
      const c = palette[k++ % palette.length];
      out[v] = lowSupport && lowSupport.has(v) ? lighten(c) : c;
    }
  });
  return out;
}

/** A lighter shade of a hex color (mixed with white): flat clades with TBE < 0.9. */
export function lighten(hex, f = 0.55) {
  const m = /^#?([0-9a-f]{6})$/i.exec(`${hex}`);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c + (255 - c) * f).toString(16).padStart(2, "0");
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/** Ids of groups with TBE < 0.9 (flat_groups low_support, or tbe < 0.9) for a label key. */
export function lowSupportIds(doc, key) {
  const out = new Set();
  if (!isCladesFinal(doc) || !Array.isArray(doc.flat_groups?.[key])) return out;
  doc.flat_groups[key].forEach((g) => {
    if (g.low_support === true || (g.low_support == null && g.tbe != null && Number(g.tbe) < 0.9)) out.add(g.id);
  });
  return out;
}

/** Field name -> label key ("Flat clade A" -> "flat_clade_A"). */
export function cfKeyOfField(field) {
  return Object.keys(CF_FIELDS).find((k) => CF_FIELDS[k] === field) || null;
}

/** Compact legend of a strip: [{ value, label, color, cells }] in color order, grey groups last. */
export function stripLegend(colors, cells, field, patient = "") {
  const n = new Map();
  cells.forEach((c) => {
    const v = c[field];
    if (v != null && v !== "") n.set(`${v}`, (n.get(`${v}`) || 0) + 1);
  });
  const muted = (v) => v === "unassigned" || v === NA_TREE || v === "tumor root (no clade)";
  return Object.keys(colors)
    .filter((v) => n.has(v))
    .map((v) => ({ value: v, label: shortGroup(v, patient), color: colors[v], cells: n.get(v) }))
    .sort((a, b) => Number(muted(a.value)) - Number(muted(b.value)));
}

/** Level choices: "all", 1..max_level, "terminal". */
export function levelOptions(doc) {
  if (!isCladesFinal(doc)) return [];
  const max = doc.clades.reduce((m, c) => Math.max(m, c.level || 0), 0);
  return ["all", ...Array.from({ length: max }, (_, i) => i + 1), "terminal"];
}

/** Clades shown for a level choice and a minimum stem (SNVs). */
export function visibleClades(doc, { level = "all", minStem = 5 } = {}) {
  if (!isCladesFinal(doc)) return [];
  return doc.clades.filter((c) => {
    if (!(Number(c.stem_snvs) >= minStem)) return false;
    if (level === "all" || level == null) return true;
    if (level === "terminal") return Boolean(c.terminal);
    return c.level === Number(level);
  });
}

/**
 * Where each clade sits on the drawn tree: rows (min..max of its member rows), the deepest internal node spanning
 * them (its x is where the shading starts), and whether the rows are contiguous (false = the clade is not a clade of
 * the drawn tree, e.g. another tree topology is drawn; tumorCells = ids of the file's tumor cells, other rows may sit
 * inside a clade). Clades with no drawn member are left out.
 */
export function cladeOverlay(layout, order, clades, tumorCells = null) {
  if (!layout || !Array.isArray(layout.nodes) || !clades?.length) return [];
  const rowOf = new Map(order.map((id, i) => [`${id}`, i]));
  const leafRows = new Set(layout.nodes.filter((n) => n.isLeaf).map((n) => n.firstLeaf));
  const out = [];
  clades.forEach((c) => {
    const rows = (c.members || []).map((id) => rowOf.get(`${id}`)).filter((r) => r != null && leafRows.has(r));
    if (!rows.length) return;
    const row0 = Math.min(...rows);
    const row1 = Math.max(...rows);
    let node = -1;
    layout.nodes.forEach((n, k) => {
      if (n.isLeaf || n.firstLeaf > row0 || n.lastLeaf < row1) return;
      if (node < 0 || layout.nodes[node].lastLeaf - layout.nodes[node].firstLeaf > n.lastLeaf - n.firstLeaf) node = k;
    });
    if (node < 0) return;
    const span = layout.nodes[node];
    // contiguous: no other tumor cell drawn inside the clade's rows (normal cells branching off its stem may be)
    const members = new Set(rows);
    let intruders = 0;
    for (let r = row0; r <= row1; r += 1) {
      if (!members.has(r) && (!tumorCells || tumorCells.has(`${order[r]}`))) intruders += 1;
    }
    out.push({ id: c.id, clade: c, row0, row1, node, x: span.x, drawnRows: rows.length, contiguous: intruders === 0 });
  });
  return out;
}

/** The smallest overlay clade holding a tree node's rows and starting at or left of it (null if none). */
export function cladeAtNode(overlay, node) {
  if (!node || !overlay?.length) return null;
  let best = null;
  overlay.forEach((o) => {
    if (o.row0 > node.firstLeaf || o.row1 < node.lastLeaf || o.x > node.x + 1e-12) return;
    if (!best || o.row1 - o.row0 < best.row1 - best.row0) best = o;
  });
  return best;
}

/** Tooltip lines of a clade. */
export function cladeTooltip(c) {
  if (!c) return [];
  return [
    ["Final clade", c.id],
    ["Cells", c.cells_in_report != null && c.cells_in_report !== c.cells ? `${c.cells} (${c.cells_in_report} in this report)` : `${c.cells}`],
    ["Stem SNVs", `${Math.round(c.stem_snvs)}`],
    ["TBE", Number(c.tbe).toFixed(2)],
    ["Level", c.terminal ? `${c.level} (terminal)` : `${c.level}`],
  ];
}

/**
 * Icicle grid aligned with the rows: one column per level (1..max), then one per lineage.
 * cladeAt(row, col) is the clade on the cell's path at that level (null past its deepest clade or below minStem);
 * lineageAt(row, k) is true when the row's cell is in lineage k.
 */
export function icicleModel(doc, order, { minStem = 5 } = {}) {
  if (!isCladesFinal(doc)) return null;
  const byId = new Map(doc.clades.map((c) => [c.id, c]));
  const levels = doc.clades.reduce((m, c) => Math.max(m, c.level || 0), 0);
  const lineages = (doc.lineages || []).map((l) => ({ ...l, set: new Set((l.members || []).map(String)) }));
  const paths = order.map((id) => doc.cells[id]?.path || null);
  const cladeAt = (row, level) => {
    const p = paths[row];
    const c = p && p[level - 1] ? byId.get(p[level - 1]) : null;
    return c && Number(c.stem_snvs) >= minStem ? c : null;
  };
  const lineageAt = (row, k) => Boolean(lineages[k]?.set.has(`${order[row]}`));
  return { levels, lineages, cladeAt, lineageAt, byId };
}

/** Member cells of a clade that are drawn (row order). */
export function drawnMembers(clade, order) {
  const set = new Set((clade?.members || []).map(String));
  return order.filter((id) => set.has(`${id}`));
}

/** Muted labels: drawn grey on the strip and left in the default branch color on the tree. */
export function isMutedLabel(v) {
  return v == null || v === "" || v === "unassigned" || v === NA_TREE || v === "tumor root (no clade)";
}

/**
 * Per-node group of a drawn tree: a node takes a label when every leaf below it carries that same (non-muted) label, so a
 * clade's whole subtree (its stem branch down to its tips) is colored. leafLabels[row] = label of the leaf drawn on that row.
 */
export function subtreeGroups(layout, leafLabels) {
  if (!layout || !Array.isArray(layout.nodes)) return [];
  const out = new Array(layout.nodes.length).fill(null);
  for (let k = layout.nodes.length - 1; k >= 0; k -= 1) {
    const n = layout.nodes[k];
    if (n.isLeaf) {
      const v = leafLabels[n.firstLeaf];
      out[k] = isMutedLabel(v) ? null : `${v}`;
    } else {
      const kids = (n.children || []).map((c) => out[c]);
      out[k] = kids.length && kids[0] != null && kids.every((v) => v === kids[0]) ? kids[0] : null;
    }
  }
  return out;
}
