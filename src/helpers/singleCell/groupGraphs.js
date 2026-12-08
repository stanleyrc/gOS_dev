// Cell groups with pseudobulk genome graphs (brief 74): a report's graph bundle (cells_bundle.json, make_sc_matrix.py)
// may declare groups [{ id, label, color, cells: [cell ids], n_cells, graph: <unit folder>, coverage, coverage_bytes,
// ploidy, segments: { c, s, e, y } }]. The Single-Cell tab then shows the per-cell heatmap, the groups' pseudobulk
// graphs, or both (?view=cells|graphs|both, ?group=<id>,<id>), on the same locus; each group gets a summary row (its
// graph's segment CN) at the top of its block in the heatmap (?gsum=0 hides them). Pure helpers (no d3, no axios).

export const VIEW_PARAM = "view";
export const GROUP_PARAM = "group";
export const SUMMARY_PARAM = "gsum";
export const ORDER_PARAM = "gorder";
// brief 95: ?groups= is accepted as an alias of ?group=; ?only=1 limits the heatmap to the picked groups; ?gby= the grouping
export const GROUPS_ALIAS = "groups";
export const ONLY_PARAM = "only";
export const GROUPING_PARAM = "gby";
export const VIEWS = ["cells", "graphs", "both"];
// brief 82: Both is the default for reports with groups (cards without groups have no view switch)
export const DEFAULT_VIEW = "both";
// brief 95: the pick (ticked groups) is unbounded (it also drives "Show selected only"); at most MAX_GROUPS graphs stack
export const MAX_GROUPS = 6;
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

/** ?group=a,b,c (or ?groups=) -> ids (known ones only when `known` is given). */
export function readGroupPick(search, known = null) {
  const p = params(search);
  const raw = p.get(GROUP_PARAM) || p.get(GROUPS_ALIAS);
  if (!raw) return [];
  const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
  return known ? ids.filter((id) => known.includes(id)) : ids;
}

/** ?only=1: the heatmap shows the picked groups' rows only (brief 95). */
export const readGroupOnly = (search) => params(search).get(ONLY_PARAM) === "1";

/** ?gby=<grouping id> (brief 95), or null. */
export const readGrouping = (search) => params(search).get(GROUPING_PARAM) || null;

/**
 * Groupings of a bundle (brief 95): bundle.groupings = [{ id, label, note, groups? }] (a grouping without its own
 * groups uses bundle.groups). Returns { groups (raw, of the active grouping), groupings: [{ id, label, note, nGraphs }],
 * active }. Without groupings: the bundle's groups as the only (unnamed) grouping.
 */
export function resolveGrouping(bundle, wanted = null) {
  const base = Array.isArray(bundle?.groups) ? bundle.groups : [];
  const list = Array.isArray(bundle?.groupings) ? bundle.groupings.filter((g) => g && g.id != null) : [];
  if (!list.length) return { groups: base, groupings: [], active: null };
  const groupsOfEntry = (e) => (Array.isArray(e.groups) ? e.groups : base);
  const groupings = list.map((e) => ({
    id: `${e.id}`,
    label: `${e.label ?? e.id}`,
    note: e.note || null,
    nGroups: groupsOfEntry(e).length,
    nGraphs: groupsOfEntry(e).filter((g) => g && g.graph).length,
  }));
  const hit = list.find((e) => `${e.id}` === `${wanted}`) || list[0];
  return { groups: groupsOfEntry(hit), groupings, active: `${hit.id}` };
}

/**
 * Two reports shown as one card (brief 95): record / bundle field card_views = { cells: <report>, pseudobulks: <report> }
 * (an object, or its JSON text). Returns { cells, pseudobulks } or null.
 */
export function cardViewsOf(...sources) {
  for (const src of sources) {
    let v = src?.card_views;
    if (typeof v === "string") {
      try {
        v = JSON.parse(v);
      } catch (e) {
        v = null;
      }
    }
    if (v && typeof v === "object" && v.cells && v.pseudobulks) return { cells: `${v.cells}`, pseudobulks: `${v.pseudobulks}`, label: v.label ? `${v.label}` : null };
  }
  return null;
}

/** ?gsum=0 hides the summary rows (default shown). */
export const readSummaryRows = (search) => params(search).get(SUMMARY_PARAM) !== "0";
/** ?gorder=tree|groups, else the bundle's row_order ("tree" keeps the tree, summary rows below it); default: group blocks. */
export const readGroupOrder = (search, fallback = null) => {
  const v = params(search).get(ORDER_PARAM) || fallback;
  return v === "tree" ? "tree" : "groups";
};

/** The search string with the view / pick / only written (defaults dropped; ?groups= folds into ?group=). */
export function writeGroupState(search, { view, pick, only = undefined }) {
  const p = params(search);
  if (view && view !== DEFAULT_VIEW) p.set(VIEW_PARAM, view);
  else p.delete(VIEW_PARAM);
  p.delete(GROUPS_ALIAS);
  if (pick && pick.length) p.set(GROUP_PARAM, pick.join(","));
  else p.delete(GROUP_PARAM);
  if (only !== undefined) {
    p.delete(ONLY_PARAM); // written last, after group=
    if (only && pick && pick.length) p.set(ONLY_PARAM, "1");
  }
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
