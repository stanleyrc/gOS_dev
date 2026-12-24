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
//   cnHighRamp    CN heat maps: deck palette 0..500, CN 11+ on a continuous log ramp (legend bar), "CN / ploidy" switch
//   hicRawDefault Hi-C maps open on raw counts (else "auto")
//   cardWrap      case-list cards wrap long titles / tags / summaries (and 3-line headlines) instead of clipping them
//   tbTrackToggles  Track Browser: Tracks row (Total CN, Coverage, Allelic CN, Het SNPs, SNVs, Junctions) with file probes
//   homeCohort    home page opens on the Single-Cell Cohort tab instead of Patients (default is Patients)
//   tbSmoothZoom  Track Browser: smooth wheel / drag zoom (one redraw per frame, CSS preview for one window)
//   hideUnavailableSummary  report header: single-cell summary strip fields that are "not available (...)" and bulk
//                 summary fields without a value (N/A) are left out (Purity/Ploidy stays)
//   graphAb       the Graph A/B tab (22): two sets of genome graphs of the same cells side by side (graph_ab.json)
//   graphSet      the page says which genome graphs it shows and what still comes from the graphs in use (graph_set.json)
// Graph-picker reports (metadata graph_picker) always get the two Track Browser features.
export const DATASET_FEATURES = [
  "homeSamples", "homeDedupe", "finalClades", "ampliconZoom", "trackBrowser", "fitRows", "sampleLabels", "pinPatientColumn",
  "cnHighRamp", "hicRawDefault", "cardWrap", "tbTrackToggles", "tbSmoothZoom", "hideUnavailableSummary", "homeCohort", "graphAb", "graphSet",
];

/** Whether a dataset opted in to `name` (scDefaults[name] === true). */
export const datasetFeature = (dataset, name) => Boolean(dataset?.scDefaults && dataset.scDefaults[name] === true);

/**
 * Whether the home page should switch to the Single-Cell Cohort tab. Since 12-15 the default home is the Patients list;
 * only a dataset that opts in (scDefaults.homeCohort) lands on the cohort tab, once, unless a deep link or the user chose
 * a tab. Explicit links (?scview=, help "Go" to a cohort view, the cohort tab itself) are unaffected.
 */
export function landsOnCohort({ dataset, alreadyLanded, deepLinkTab, activeTab, isSingleCell, hasPatients, returning = false }) {
  // returning from a report (breadcrumb / back button) keeps the tab the list was on
  return !returning && !alreadyLanded && !deepLinkTab && activeTab === "cases" && Boolean(isSingleCell) && Boolean(hasPatients) && datasetFeature(dataset, "homeCohort") && !datasetFeature(dataset, "homeSamples");
}
