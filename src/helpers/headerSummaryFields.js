// d3-free: which bulk header summary fields to draw. With the dataset flag scDefaults.hideUnavailableSummary, fields
// whose value is missing (would read N/A) are left out; without it every field is drawn (unchanged behavior).
// Purity / Ploidy is drawn separately by the header and is not filtered here.

const nested = (record, path) => `${path}`.split(".").reduce((v, k) => (v == null ? undefined : v[k]), record);

/** True for a value the header would show as N/A: null / undefined / "" / NaN / "NA" / "N/A". */
export function isMissingValue(v) {
  if (v == null) return true;
  if (typeof v === "number") return !Number.isFinite(v);
  const s = `${v}`.trim();
  return s === "" || /^(n\/?a|nan|null)$/i.test(s);
}

/** Whether a header field has a value; coverage counts as present when tumor or normal coverage is. */
export function headerFieldAvailable(metadata, field) {
  if (field === "tumor_median_coverage") return !isMissingValue(metadata?.tumor_median_coverage) || !isMissingValue(metadata?.normal_median_coverage);
  return !isMissingValue(nested(metadata, field));
}

/** Header summary fields to draw: all of `fields`, or only the available ones when `hideUnavailable`. */
export function shownHeaderFields(fields = [], metadata = {}, hideUnavailable = false) {
  return hideUnavailable ? fields.filter((f) => headerFieldAvailable(metadata, f)) : fields;
}
