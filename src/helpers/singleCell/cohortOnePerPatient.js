// "One per patient" for the Single-Cell Cohort views: a dataset can list several reports (graph versions) of one
// patient (e.g. BWH69_v7d5_c11 and BWH69_v7d5_c11_c14A). With the switch on, every cohort view gets one report per
// patient: the canonical one from chooseCanonical (helpers/reportDataTypes), plus only that report's cells.
// d3-free so it can be unit tested.
import { dedupeReports, isDedupeOn } from "../reportDataTypes";
import { isCellRecord, isPatientRecord, patientKeyOf } from "./cellFiles";

const reportIdOf = (r) => `${r?.caseReportId ?? r?.pair ?? ""}`;

/**
 * Default of the "One per patient" switch for a dataset: scDefaults.homeDedupe when set (true or false), else on for
 * single-cell datasets (records with patient entries), else off (bulk card lists are unchanged).
 */
export function dedupeDefault(dataset, records = []) {
  const flag = dataset?.scDefaults?.homeDedupe;
  if (flag === true || flag === false) return flag;
  return (records || []).some(isPatientRecord);
}

/** Whether "One per patient" is on: an explicit filters.dedupe (URL dedupe=0/1, the switch) wins, else dedupeDefault. */
export const onePerPatientOn = (filters, dataset, records) => isDedupeOn(filters || {}, dedupeDefault(dataset, records));

/**
 * Cohort records with one report per patient. Keeps non-patient records, the canonical patient record of each group
 * and the cells of kept reports; drops the other versions and their cells. Returns
 * { records, folded: [{ patient, canonical, hidden: [report ids] }] } (folded only lists patients with hidden versions).
 * With `on` false the records come back unchanged.
 */
export function onePerPatientRecords(records = [], on = true) {
  if (!on) return { records, folded: [] };
  const patients = records.filter(isPatientRecord);
  const kept = dedupeReports(patients);
  if (kept.length === patients.length) return { records, folded: [] };
  const keptIds = new Set(kept.map(reportIdOf));
  const dropped = new Set(patients.map(reportIdOf).filter((id) => !keptIds.has(id)));
  const out = records.filter((r) => {
    if (isPatientRecord(r)) return keptIds.has(reportIdOf(r));
    if (isCellRecord(r)) return !dropped.has(patientKeyOf(r));
    return true;
  });
  const folded = kept
    .filter((r) => r._versions?.length)
    .map((r) => ({ patient: `${r.patient ?? reportIdOf(r)}`, canonical: reportIdOf(r), hidden: r._versions.map(reportIdOf) }));
  // the records themselves, not dedupeReports' copies (they carry _versions); same order as the input
  return { records: out, folded };
}

/* ---- cohort JSON keys vs the shown reports ---- */
// _cohort/*.json files are keyed by the report they were computed on (e.g. BWH69_v7d5_c11) or by the patient name
// (BWH69). When the canonical report is another version (BWH69_v7d5_c11_c14A) a key is resolved to the shown report
// of the same patient, so cohort rows keep their order and still open a report.

const patientOfSummary = (s) => `${s?.record?.patient ?? `${s?.caseReportId ?? ""}`.split("_")[0]}`;
const patientOfKey = (key) => `${key ?? ""}`.split("_")[0];

/** The summary a cohort JSON key belongs to: the exact report, else the shown report of the same patient (or null). */
export function cohortSummaryFor(summaries = [], key) {
  if (key == null) return null;
  const k = `${key}`;
  const exact = summaries.find((s) => `${s.caseReportId}` === k);
  if (exact) return exact;
  const p = patientOfKey(k);
  return summaries.find((s) => patientOfSummary(s) === k || patientOfSummary(s) === p) || null;
}

/**
 * Cohort JSON keys in summary order: for each summary its exact key, else a key of the same patient; then the keys no
 * summary claims, sorted. Data lookups keep using the returned (file) keys.
 */
export function cohortKeyOrder(summaries = [], keys = []) {
  const all = (keys || []).map((k) => `${k}`);
  const order = [];
  summaries.forEach((s) => {
    const id = `${s.caseReportId}`;
    const hit = all.includes(id) ? id : all.find((k) => !order.includes(k) && cohortSummaryFor([s], k) === s);
    if (hit && !order.includes(hit)) order.push(hit);
  });
  return [...order, ...all.filter((k) => !order.includes(k)).sort()];
}
