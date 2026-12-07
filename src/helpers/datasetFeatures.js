// Opt-in per-dataset UI features (datasets.json `scDefaults.<flag>: true`). A dataset that does not set a flag keeps the
// behavior of the live single-cell GBM build (a82ceb46), so new defaults never change existing datasets silently.
//   homeSamples   open on the Patients / Samples card list (else single-cell datasets land on the Single-Cell Cohort tab)
//   homeDedupe    "One per patient" on by default on the home card list (an explicit dedupe=0/1 still wins)
//   finalClades   load clades_final.json: paper tree drawn by default, final-clade labels, boxes and icicle
//   ampliconZoom  load amplicon_catalog.json and show "Zoom to an amplicon" (catalog or walks) and ?ampsel= links
//   trackBrowser  the Track Browser tab (21)
//   fitRows       heat map "auto" row height fits the viewport (1-4 px rows) instead of the 6 px default
//   sampleLabels  bulk samples as cells: cells are named by sample_label / timepoint (+ PURPLE status if not NORMAL)
//   pinPatientColumn  cohort sample table: the patient column is pinned on the left next to the sample column
export const DATASET_FEATURES = ["homeSamples", "homeDedupe", "finalClades", "ampliconZoom", "trackBrowser", "fitRows", "sampleLabels", "pinPatientColumn"];

/** Whether a dataset opted in to `name` (scDefaults[name] === true). */
export const datasetFeature = (dataset, name) => Boolean(dataset?.scDefaults && dataset.scDefaults[name] === true);

/**
 * Whether the home page should switch to the Single-Cell Cohort tab: once, for single-cell datasets with patient records,
 * unless a deep link or the user chose a tab, or the dataset opened on its card list (homeSamples).
 */
export function landsOnCohort({ dataset, alreadyLanded, deepLinkTab, activeTab, isSingleCell, hasPatients }) {
  return !alreadyLanded && !deepLinkTab && activeTab === "cases" && Boolean(isSingleCell) && Boolean(hasPatients) && !datasetFeature(dataset, "homeSamples");
}
