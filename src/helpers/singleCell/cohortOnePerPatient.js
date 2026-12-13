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
