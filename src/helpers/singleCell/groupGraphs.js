// Cell groups with pseudobulk genome graphs (brief 74): a report's graph bundle (cells_bundle.json, make_sc_matrix.py)
// may declare groups [{ id, label, color, cells: [cell ids], n_cells, graph: <unit folder>, coverage, coverage_bytes,
// ploidy, segments: { c, s, e, y } }]. The Single-Cell tab then shows the per-cell heatmap, the groups' pseudobulk
// graphs, or both (?view=cells|graphs|both, ?group=<id>,<id>), on the same locus; each group gets a summary row (its
// graph's segment CN) at the top of its block in the heatmap (?gsum=0 hides them). Pure helpers (no d3, no axios).

export const VIEW_PARAM = "view";
export const GROUP_PARAM = "group";
export const SUMMARY_PARAM = "gsum";
export const ORDER_PARAM = "gorder";
export const VIEWS = ["cells", "graphs", "both"];
// brief 82: Both is the default for reports with groups (cards without groups have no view switch)
export const DEFAULT_VIEW = "both";
export const MAX_GROUPS = 3;
// a group's summary row: a pseudo-cell id that cannot clash with a record id
export const SUMMARY_PREFIX = "__group__:";
export const summaryIdOf = (groupId) => `${SUMMARY_PREFIX}${groupId}`;
export const isSummaryId = (id) => typeof id === "string" && id.startsWith(SUMMARY_PREFIX);
export const groupIdOfSummary = (id) => (isSummaryId(id) ? id.slice(SUMMARY_PREFIX.length) : null);

const params = (search) => {
  try {
    return new URLSearchParams(search || "");
  } catch (e) {
    return new URLSearchParams("");
  }
};

/** ?view= (cells | graphs | both; default both). */
export function readGroupView(search) {
  const v = params(search).get(VIEW_PARAM);
  return VIEWS.includes(v) ? v : DEFAULT_VIEW;
}

/** ?group=a,b,c -> ids (at most MAX_GROUPS, known ones only when `known` is given). */
export function readGroupPick(search, known = null) {
  const raw = params(search).get(GROUP_PARAM);
  if (!raw) return [];
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
  const ok = known ? ids.filter((id) => known.includes(id)) : ids;
  return ok.slice(0, MAX_GROUPS);
}

/** ?gsum=0 hides the summary rows (default shown). */
export const readSummaryRows = (search) => params(search).get(SUMMARY_PARAM) !== "0";
/** ?gorder=tree|groups, else the bundle's row_order ("tree" keeps the tree, summary rows below it); default: group blocks. */
export const readGroupOrder = (search, fallback = null) => {
  const v = params(search).get(ORDER_PARAM) || fallback;
  return v === "tree" ? "tree" : "groups";
};

/** The search string with the view / pick written (defaults dropped). */
export function writeGroupState(search, { view, pick }) {
  const p = params(search);
  if (view && view !== DEFAULT_VIEW) p.set(VIEW_PARAM, view);
  else p.delete(VIEW_PARAM);
  if (pick && pick.length) p.set(GROUP_PARAM, pick.slice(0, MAX_GROUPS).join(","));
  else p.delete(GROUP_PARAM);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Groups of a bundle, validated: [{ id, label, color, cells, ... }] (empty when none). */
export function groupsOf(bundleGroups) {
  if (!Array.isArray(bundleGroups)) return [];
  return bundleGroups
    .filter((g) => g && g.id != null)
    .map((g) => ({
      ...g,
      id: `${g.id}`,
      label: `${g.label ?? g.id}`,
      cells: Array.isArray(g.cells) ? g.cells.map(String) : [],
      ploidy: Number.isFinite(Number(g.ploidy)) && g.ploidy != null ? Number(g.ploidy) : null,
    }));
}

/** gGnome.js-like JSON (intervals only) from a group's segments, for the heatmap row. */
export function summaryGenome(segments) {
  if (!segments || !Array.isArray(segments.c)) return null;
  const intervals = segments.c.map((c, i) => ({
    iid: i + 1,
    chromosome: c,
    startPoint: segments.s[i],
    endPoint: segments.e[i],
    y: segments.y[i],
    type: "interval",
    strand: "*",
  }));
  return { settings: {}, intervals, connections: [] };
}

/**
 * Cells with their group: members take clone_id = the group's label (so the clone strip, colors and default order
 * follow the groups) and sc_group = its id. Returns { cells, clones } (clones: [{ clone_id, color }] to add).
 */
export function applyGroups(cells, groups) {
  const groupOfCell = new Map();
  groups.forEach((g) => g.cells.forEach((c) => {
    if (!groupOfCell.has(c)) groupOfCell.set(c, g);
  }));
  const out = (cells || []).map((c) => {
    const g = groupOfCell.get(`${c.cell_id}`);
    return g ? { ...c, clone_id: g.label, sc_group: g.id } : c;
  });
  const clones = groups.filter((g) => g.color).map((g) => ({ clone_id: g.label, color: g.color }));
  return { cells: out, clones };
}

/** Summary pseudo-cells (one per group with segments). */
export function summaryCells(groups, patientKey = null) {
  return groups
    .filter((g) => g.segments)
    .map((g) => ({
      cell_id: summaryIdOf(g.id),
      pair: summaryIdOf(g.id),
      entry_type: "cell",
      patient_id: patientKey,
      clone_id: g.label,
      sc_group: g.id,
      group_summary: true,
      label: `${g.label} pseudobulk (${g.n_cells ?? g.cells.length} cells)`,
      ploidy: g.ploidy,
      n_cells: g.n_cells ?? g.cells.length,
      source_unit: g.graph || undefined,
    }));
}

/**
 * Row order in group blocks: per group (declared order) its summary row (when shown) then its member cells in the
 * order given (e.g. the inferred tree's leaves), then the cells in no group.
 */
export function groupBlockOrder(order, groups, { summary = true } = {}) {
  const pos = new Map((order || []).map((id, i) => [`${id}`, i]));
  const placed = new Set();
  const out = [];
  groups.forEach((g) => {
    if (summary && g.segments) out.push(summaryIdOf(g.id));
    g.cells
      .filter((c) => pos.has(c) && !placed.has(c))
      .sort((a, b) => pos.get(a) - pos.get(b))
      .forEach((c) => {
        placed.add(c);
        out.push(c);
      });
  });
  (order || []).forEach((id) => {
    if (!placed.has(`${id}`) && !isSummaryId(id)) out.push(id);
  });
  return out;
}

/** Display size of a byte count ("31.6 MB"). */
export function formatBytes(n) {
  if (!Number.isFinite(n)) return "";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} kB`;
  return `${n} B`;
}

// coverage above this many bytes is off until asked for (1 kb genome-wide arrows of large pseudobulks are ~30 MB)
export const COVERAGE_AUTO_BYTES = 8e6;

/** The group of a cell id (first group listing it), or null. */
export function groupOfCell(groups, cellId) {
  if (cellId == null || isSummaryId(cellId)) return null;
  const id = `${cellId}`;
  return (groups || []).find((g) => g.cells.includes(id)) || null;
}

/**
 * The cell a selection change points at (brief 82): the last id in `now` that was not in `before` (a click adds one),
 * else the last id of `now` when the selection shrank to a different set; summary rows are skipped. null when none.
 */
export function focusCellOf(before, now) {
  const real = (now || []).filter((id) => !isSummaryId(id));
  if (!real.length) return null;
  const prev = new Set((before || []).map(String));
  const added = real.filter((id) => !prev.has(`${id}`));
  return `${added.length ? added[added.length - 1] : real[real.length - 1]}`;
}
