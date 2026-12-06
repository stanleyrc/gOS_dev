// Coverage normalization flag (NYU, brief 48b): a graph record (datafiles.json case / cell record, or a case's
// metadata.json) may say how its coverage was normalized, e.g.
//   "normalization": "GC/map + dryclean (nf-gos default hg38 PON)"   or "ratio (old)", "GC/map, no PON", "unknown".
// An optional "normalization_note" holds the longer evidence text (shown as a tooltip).
// The flag is shown in the case header, on the single-cell patient cards, and, when the graphs of one report differ in
// normalization, in the graph picker labels and the heatmap row labels. d3-free (jest).

export const NORMALIZATION_FIELD = "normalization";
export const NORMALIZATION_NOTE_FIELD = "normalization_note";

const clean = (v) => (v == null ? null : `${v}`.trim() || null);

/** The record's normalization (trimmed string) or null. */
export function normalizationOf(record) {
  return clean(record?.[NORMALIZATION_FIELD]);
}

/** The record's normalization note or null. */
export function normalizationNoteOf(record) {
  return clean(record?.[NORMALIZATION_NOTE_FIELD]);
}

/**
 * Normalization of the open report: the case's metadata.json first, else its datafiles.json record (the case list,
 * matched by pair). Returns { value, note } or null.
 */
export function reportNormalization(metadata, records, report) {
  const own = normalizationOf(metadata);
  if (own) return { value: own, note: normalizationNoteOf(metadata) };
  const id = report ?? metadata?.pair ?? metadata?.caseReportId;
  if (id == null || !Array.isArray(records)) return null;
  const rec = records.find((r) => r && `${r.pair}` === `${id}`);
  const value = normalizationOf(rec);
  return value ? { value, note: normalizationNoteOf(rec) } : null;
}

/** True when the records carry more than one normalization (a record without the field counts as its own value). */
export function mixedNormalization(records) {
  const seen = new Set((records || []).map((r) => normalizationOf(r) ?? ""));
  return seen.size > 1;
}

/**
 * Label with the normalization appended in brackets ("WGS 2D6 [GC/map, no PON]"); unchanged when there is no
 * normalization or the label already names it (case-insensitive).
 */
export function withNormalization(label, normalization) {
  const l = label == null ? "" : `${label}`;
  const n = clean(normalization);
  if (!n || l.toLowerCase().includes(n.toLowerCase())) return l;
  return l ? `${l} [${n}]` : `[${n}]`;
}
