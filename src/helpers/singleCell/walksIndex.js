// Cohort ecDNA walks index (_cohort/walks_index.json, skilift gos_sc_walks_index.py): filters, sorting, URL state and
// row links for the cohort "ecDNA walks" view. d3-free so jest can test it.

export const WALK_STATUSES = ["curated", "figure", "unchecked"];

export const WALKS_FILTER_DEFAULTS = {
  tumors: [], // empty = every tumor
  circularOnly: false,
  minCells: 0,
  minTotal: 0,
  minMedian: 0,
  gene: "", // gene or driver gene (substring, case-insensitive)
  name: "", // any name or alias (substring, case-insensitive)
  statuses: [], // empty = every status
  walkSets: [], // empty = every walk set
  sort: "n_cells",
  desc: true,
  amplified: "auto", // PASS-only rule: "auto" = regenerated-set rows only, "on" = every row, "off" = none (?wamp=)
  recurrentOnly: true, // hide walks failing the recurrent filter where it is computed (regenerated sets); ?wrec=0 turns it off
};

// PASS walk (user rule, 12-09): max copies in any cell >= 10 AND total copies over cells >= 20 AND footprint >= 100 kb.
// No carrier-count requirement. Copies use the walk-level fields over all fitted cells when the index has them
// (walk_max_copies / walk_total_copies), the row's own copy stats otherwise; span = footprint_kb (else span_mb).
export const PASS_RULE = { minMax: 10, minTotal: 20, minSpanKb: 100 };
export const PASS_LABEL = `PASS walks only (max ≥ ${PASS_RULE.minMax} copies in a cell, ≥ ${PASS_RULE.minTotal} copies in total, span ≥ ${PASS_RULE.minSpanKb} kb)`;
const REGEN_RE = /^regen_/;

const numOr = (...xs) => {
  for (const x of xs) {
    if (x !== null && x !== undefined && x !== "" && Number.isFinite(Number(x))) return Number(x);
  }
  return null;
};

/** PASS / FAIL of a row under PASS_RULE, with every failed criterion ("max < 10; total < 20; span < 100 kb"). */
export function walkPassFilter(row, rule = PASS_RULE) {
  const max = numOr(row?.walk_max_copies, row?.max_copies) ?? 0;
  const total = numOr(row?.walk_total_copies, row?.total_copies) ?? 0;
  const mb = numOr(row?.span_mb);
  const spanKb = numOr(row?.footprint_kb, mb === null ? null : mb * 1000) ?? 0;
  const why = [];
  if (max < rule.minMax) why.push(`max < ${rule.minMax}`);
  if (total < rule.minTotal) why.push(`total < ${rule.minTotal}`);
  if (spanKb < rule.minSpanKb) why.push(`span < ${rule.minSpanKb} kb`);
  return { status: why.length ? "FAIL" : "PASS", reason: why.join("; ") };
}

/** Whether a row is a PASS walk. */
export function isPassRow(row, rule = PASS_RULE) {
  return walkPassFilter(row, rule).status === "PASS";
}

/** Recurrent filter from the index (single cell / variant of a walk with more carriers); null when not computed. */
export function walkRecurrentFilter(row) {
  if (!row?.filter_recurrent) return null;
  return { status: row.filter_recurrent, reason: row.filter_recurrent_reason || "" };
}

/** Whether the amplified-only rule applies to a row under the filters (auto: rows of a regenerated set only). */
export function amplifiedApplies(row, f = WALKS_FILTER_DEFAULTS) {
  if (f.amplified === "off") return false;
  if (f.amplified === "on") return true;
  return REGEN_RE.test(`${row?.walk_set ?? ""}`);
}

/**
 * Whether a row opens in the ecDNA tab: the index's own flag, or a row of a walk set the tab loads by ?walkset=
 * (regenerated sets, peel v4) with a report and a walk id.
 */
export function rowOpenable(row) {
  if (!row || !row.report || row.gos_id == null) return false;
  return Boolean(row.linkable) || REGEN_RE.test(`${row.walk_set ?? ""}`) || row.walk_set === "peel_v4";
}

const NUM_KEYS = { minCells: "wmincells", minTotal: "wmintotal", minMedian: "wminmed" };

const lower = (s) => `${s ?? ""}`.toLowerCase();
const listOf = (v) => (v ? `${v}`.split(",").map((x) => x.trim()).filter(Boolean) : []);

/** Every name a row goes by (display name first), deduplicated. */
export function rowNames(row) {
  const out = [];
  [row?.display_name, ...(row?.aliases || [])].forEach((n) => {
    if (n && !out.includes(n)) out.push(n);
  });
  return out;
}

/** Whether a row passes the filters. */
export function passesWalkFilters(row, f = WALKS_FILTER_DEFAULTS) {
  if (!row) return false;
  if (f.tumors?.length && !f.tumors.includes(row.tumor)) return false;
  if (f.circularOnly && !row.circular) return false;
  if ((f.minCells || 0) > 0 && !((row.n_cells ?? 0) >= f.minCells)) return false;
  if ((f.minTotal || 0) > 0 && !((row.total_copies ?? 0) >= f.minTotal)) return false;
  if ((f.minMedian || 0) > 0 && !((row.median_copies ?? 0) >= f.minMedian)) return false;
  if (f.statuses?.length && !f.statuses.includes(row.status)) return false;
  if (f.walkSets?.length && !f.walkSets.includes(row.walk_set)) return false;
  if (f.gene) {
    const g = lower(f.gene).trim();
    if (g && ![...(row.genes || []), ...(row.driver_genes || [])].some((x) => lower(x).includes(g))) return false;
  }
  if (f.name) {
    const q = lower(f.name).trim();
    if (q && ![...rowNames(row), row.gos_id, row.peel_name].some((x) => lower(x).includes(q))) return false;
  }
  if (amplifiedApplies(row, f) && !isPassRow(row)) return false;
  if (f.recurrentOnly && walkRecurrentFilter(row) && walkRecurrentFilter(row).status !== "PASS") return false;
  return true;
}

/** Rows passing every filter except PASS-only but failing that one (the count it hides). */
export function amplifiedHidden(rows = [], f = WALKS_FILTER_DEFAULTS) {
  const off = { ...f, amplified: "off" };
  return rows.filter((r) => passesWalkFilters(r, off) && !passesWalkFilters(r, f)).length;
}

/** Rows passing every filter except recurrent-only but failing that one (the count it hides). */
export function recurrentHidden(rows = [], f = WALKS_FILTER_DEFAULTS) {
  const off = { ...f, recurrentOnly: false };
  return rows.filter((r) => passesWalkFilters(r, off) && !passesWalkFilters(r, f)).length;
}

const STATUS_RANK = { curated: 0, figure: 1, unchecked: 2 };

/** Sort value of a row for a column key (missing numbers sort last in either direction). */
function sortValue(row, key) {
  if (key === "status") return STATUS_RANK[row.status] ?? 9;
  if (key === "display_name" || key === "tumor" || key === "walk_set") return lower(row[key]);
  if (key === "drivers") return lower((row.driver_genes || []).join(","));
  const v = row[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Rows sorted by `key` (ties: tumor, then display name). */
export function sortWalkRows(rows = [], key = "n_cells", desc = true) {
  const dir = desc ? -1 : 1;
  return rows.slice().sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    if (va == null && vb != null) return 1;
    if (vb == null && va != null) return -1;
    if (va != null && vb != null && va !== vb) return (va < vb ? -1 : 1) * dir;
    return lower(a.tumor).localeCompare(lower(b.tumor)) || lower(a.display_name).localeCompare(lower(b.display_name));
  });
}

/** Filtered and sorted rows. */
export function selectWalkRows(rows = [], f = WALKS_FILTER_DEFAULTS) {
  return sortWalkRows(rows.filter((r) => passesWalkFilters(r, f)), f.sort, f.desc);
}

/** Counts per status / tumor of a row list (for the header and chips). */
export function walkRowCounts(rows = []) {
  const status = {};
  const tumor = {};
  rows.forEach((r) => {
    status[r.status] = (status[r.status] || 0) + 1;
    tumor[r.tumor] = (tumor[r.tumor] || 0) + 1;
  });
  return { n: rows.length, status, tumor };
}

/** Filters from a query string (?wtumor=A,B&wcirc=1&wmincells=5&wmintotal=..&wminmed=..&wgene=..&wname=..&wstatus=..&wset=..&wsort=..&wasc=1). */
export function parseWalkFilters(search = "") {
  const p = new URLSearchParams(search);
  const f = { ...WALKS_FILTER_DEFAULTS };
  f.tumors = listOf(p.get("wtumor"));
  f.circularOnly = p.get("wcirc") === "1";
  Object.entries(NUM_KEYS).forEach(([k, q]) => {
    const n = Number(p.get(q));
    if (p.get(q) != null && Number.isFinite(n) && n >= 0) f[k] = n;
  });
  f.gene = p.get("wgene") || "";
  f.name = p.get("wname") || "";
  f.statuses = listOf(p.get("wstatus")).filter((s) => WALK_STATUSES.includes(s));
  f.walkSets = listOf(p.get("wset"));
  if (p.get("wsort")) f.sort = p.get("wsort");
  f.desc = p.get("wasc") !== "1";
  f.amplified = ["on", "off"].includes(p.get("wamp")) ? p.get("wamp") : "auto";
  f.recurrentOnly = p.get("wrec") !== "0";
  return f;
}

/** Query string with the filters written in (defaults removed), other parameters kept. */
export function withWalkFilters(search = "", f = WALKS_FILTER_DEFAULTS) {
  const p = new URLSearchParams(search);
  const set = (k, v) => (v ? p.set(k, v) : p.delete(k));
  set("wtumor", (f.tumors || []).join(","));
  set("wcirc", f.circularOnly ? "1" : "");
  Object.entries(NUM_KEYS).forEach(([k, q]) => set(q, f[k] > 0 ? `${f[k]}` : ""));
  set("wgene", f.gene || "");
  set("wname", f.name || "");
  set("wstatus", (f.statuses || []).join(","));
  set("wset", (f.walkSets || []).join(","));
  set("wsort", f.sort && f.sort !== WALKS_FILTER_DEFAULTS.sort ? f.sort : "");
  set("wasc", f.desc === false ? "1" : "");
  set("wamp", f.amplified === "on" || f.amplified === "off" ? f.amplified : "");
  set("wrec", f.recurrentOnly ? "" : "0");
  const s = p.toString();
  return s ? `?${s}` : "";
}

/**
 * Link of a row to its tumor's ecDNA tab (tab 14) with the walk selected (?walk=<gos id>), or null when the walk has
 * no gOS walk to open. The current dataset is kept when it holds the row's report (`reports`, else the index's
 * canonical flag); otherwise the full dataset (`fallbackDataset`) that lists every report.
 */
/**
 * Whether a row's report is one of the current dataset's reports (`reports`: its case report ids); without that list,
 * the index's canonical_report flag decides.
 */
export function rowInDataset(row, reports = null) {
  if (Array.isArray(reports) || reports instanceof Set) {
    const set = reports instanceof Set ? reports : new Set(reports.map((x) => `${x}`));
    return set.has(`${row?.report}`);
  }
  return Boolean(row?.canonical_report);
}

export function walkRowHref(row, { dataset, fallbackDataset = "gbm-sc", base = "", reports = null } = {}) {
  if (!rowOpenable(row)) return null;
  const ds = dataset && rowInDataset(row, reports) ? dataset : fallbackDataset;
  const q = new URLSearchParams({ dataset: `${ds}`, report: `${row.report}`, tab: "14", walk: `${row.gos_id}` });
  if (row.walk_set && row.walk_set !== "current") q.set("walkset", row.walk_set);
  return `${base}?${q.toString()}`;
}
