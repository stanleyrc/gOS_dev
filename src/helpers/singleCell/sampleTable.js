// Pure helpers for the cohort sample table (_cohort/sample_table.json).

/** Rows whose any cell contains `query` (case-insensitive); all rows for an empty query. */
export function filterSampleRows(rows, query) {
  const q = `${query ?? ""}`.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => Object.values(r).some((v) => v != null && `${v}`.toLowerCase().includes(q)));
}

/** Sort comparator: numbers numerically, empty values last, otherwise text. */
export function compareValues(a, b) {
  const empty = (x) => x == null || x === "" || (typeof x === "number" && Number.isNaN(x));
  if (empty(a) && empty(b)) return 0;
  if (empty(a)) return 1;
  if (empty(b)) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return `${a}`.localeCompare(`${b}`, undefined, { numeric: true });
}

const PALETTE = ["#1f77b4", "#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#8c564b", "#e377c2", "#17becf", "#7f7f7f", "#bcbd22"];

/** Stable color per distinct value of a tag column (values in order of first appearance). */
export function tagColors(rows, key) {
  const seen = [];
  rows.forEach((r) => {
    const v = r[key];
    if (v != null && v !== "" && !seen.includes(`${v}`)) seen.push(`${v}`);
  });
  return Object.fromEntries(seen.map((v, i) => [v, PALETTE[i % PALETTE.length]]));
}

/** Format a number cell: integers as is, otherwise `digits` decimals; empty -> "". */
export function formatCell(v, digits = 2) {
  if (v == null || v === "") return "";
  if (typeof v === "number") return Number.isInteger(v) ? `${v}` : v.toFixed(digits);
  return `${v}`;
}

/**
 * Column specs with the "patient" column(s) pinned on the left, right after the columns already pinned there (the
 * sample column), so the patient link stays visible while the table scrolls sideways (scDefaults.pinPatientColumn).
 */
export function pinPatientColumns(spec = []) {
  const isPatient = (c) => c?.type === "patient";
  if (!spec.some(isPatient)) return spec;
  const left = spec.filter((c) => !isPatient(c) && c?.fixed === "left");
  const patients = spec.filter(isPatient).map((c) => ({ ...c, fixed: "left" }));
  const rest = spec.filter((c) => !isPatient(c) && c?.fixed !== "left");
  return [...left, ...patients, ...rest];
}
