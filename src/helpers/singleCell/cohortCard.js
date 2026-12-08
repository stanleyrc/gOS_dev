// Cohort cards: a pseudo-patient report whose rows are other reports' samples (e.g. the AML "all samples" card,
// datasets.json `scDefaults.cohortCardReports: ["AML_cohort"]`). Its tree.nwk only groups samples by patient, so
// the Single-Cell tab draws it without a cohort-level root or scale bar, and the cohort views leave the card out
// (its rows duplicate the real samples). Datasets that do not list a card are unchanged.
import { isCellRecord, isPatientRecord, patientKeyOf } from "./cellFiles";

/** Report ids a dataset marks as cohort cards (scDefaults.cohortCardReports). */
export function cohortCardReports(dataset) {
  const list = dataset?.scDefaults?.cohortCardReports;
  return new Set(Array.isArray(list) ? list.map((x) => `${x}`) : []);
}

/** Whether `reportId` is a cohort card in `dataset`. */
export const isCohortCard = (dataset, reportId) => reportId != null && cohortCardReports(dataset).has(`${reportId}`);

/** datafiles records without the cohort cards' patient and cell records (same array when the dataset has none). */
export function withoutCohortCards(records = [], dataset) {
  const cards = cohortCardReports(dataset);
  if (!cards.size) return records;
  return records.filter((r) => !((isPatientRecord(r) || isCellRecord(r)) && cards.has(patientKeyOf(r))));
}

const isCardPatient = (r, cards) => isPatientRecord(r) && cards.has(patientKeyOf(r));

/** Stable reorder: the dataset's cohort-card patient records first (in scDefaults order), then the rest in their given order. */
export function pinCohortCards(records = [], dataset) {
  const cards = cohortCardReports(dataset);
  if (!cards.size || !records.some((r) => isCardPatient(r, cards))) return records;
  const order = [...cards];
  const pinned = records.filter((r) => isCardPatient(r, cards)).sort((a, b) => order.indexOf(patientKeyOf(a)) - order.indexOf(patientKeyOf(b)));
  return [...pinned, ...records.filter((r) => !isCardPatient(r, cards))];
}

/** The cohort-card patient records of `records` (empty when the dataset lists none). */
export function cohortCardRecords(records = [], dataset) {
  const cards = cohortCardReports(dataset);
  return cards.size ? records.filter((r) => isCardPatient(r, cards)) : [];
}

/** Whether a list record is a cohort card of `dataset` (for the "Cohort" badge). */
export const isCohortCardRecord = (record, dataset) => isCardPatient(record, cohortCardReports(dataset));
