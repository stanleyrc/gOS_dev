// d3-free: the paper's final clades (clades_final.json, srctools fo_clade_hierarchy_261130/fp2_export_gos.py) on the Single-Cell tree.
//  * clade = node of the paper tree with TBE >= 0.9, >= 5 tumor cells and >= 5 stem SNVs; clades nest (level 1 = in no other clade).
//  * partition = "top clades split once" (one group per tumor cell; "<clade>_rest" = cells of a clade in none of its split children).
//  * lineage = event-defined group (Figs 4-5 and other named lineages); a lineage need not be a clade (monophyletic flag).
// The file also names the paper tree (trees/<name>.nwk) the clades were called on; withPaperTree() offers it as a drawable tree.

export const CF_FIELDS = {
  partition: "Clade group (final)",
  deepest: "Deepest clade (final)",
  lineage: "Lineage",
};
export const CF_FIELD_NAMES = new Set(Object.values(CF_FIELDS));
export const CF_COLOR_BY = ["partition", "deepest", "lineage", "none"];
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
const GROUP_PALETTE = ["#4E79A7", "#F28E2B", "#59A14F", "#E15759", "#B07AA1", "#76B7B2", "#EDC948", "#9C755F", "#FF9DA7", "#1B9E77", "#7570B3", "#D95F02", "#66A61E", "#E7298A", "#A6761D", "#17BECF"];
const UNASSIGNED = "#d9d9d9";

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

/** cells + the three final-clade fields (cells absent from the file are left without them: blank strip, never a made-up label). */
export function withCladeFinalFields(cells, doc) {
  if (!isCladesFinal(doc)) return cells;
  return cells.map((c) => {
    const r = doc.cells[c.cell_id];
    if (!r) return c;
    const extra = { [CF_FIELDS.partition]: r.partition || "unassigned", [CF_FIELDS.deepest]: r.deepest || "tumor root (no clade)" };
    const lin = lineageText(r.lineage, doc.patient);
    if (lin) extra[CF_FIELDS.lineage] = lin;
    return { ...c, ...extra };
  });
}

/** Colors for a final-clade field: groups get palette colors in tree (row) order so neighbors differ; "_rest" groups a pale grey-blue. */
export function cladeFieldColors(cells, field, order = []) {
  const byId = new Map(cells.map((c) => [c.cell_id, c]));
  const seen = [];
  const add = (v) => {
    if (v != null && v !== "" && !seen.includes(`${v}`)) seen.push(`${v}`);
  };
  order.forEach((id) => add(byId.get(id)?.[field]));
  cells.forEach((c) => add(c[field]));
  const out = {};
  let k = 0;
  seen.forEach((v) => {
    if (v === "unassigned" || v === "tumor root (no clade)") out[v] = UNASSIGNED;
    else if (v.endsWith("_rest")) out[v] = "#b8c4d6";
    else out[v] = GROUP_PALETTE[k++ % GROUP_PALETTE.length];
  });
  return out;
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
