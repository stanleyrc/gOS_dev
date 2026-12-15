import { datasetFeature, landsOnCohort } from "./datasetFeatures";

describe("per-dataset feature flags", () => {
  it("are off unless the dataset sets them to true", () => {
    expect(datasetFeature(null, "trackBrowser")).toBe(false);
    expect(datasetFeature({ id: "gbm-sc" }, "trackBrowser")).toBe(false);
    expect(datasetFeature({ scDefaults: { trackBrowser: "yes" } }, "trackBrowser")).toBe(false);
    expect(datasetFeature({ scDefaults: { trackBrowser: true } }, "trackBrowser")).toBe(true);
  });
  it("single-cell datasets open on Patients by default; homeCohort opts in to the cohort tab", () => {
    const sc = { id: "gbm-sc" };
    const b = { alreadyLanded: false, deepLinkTab: null, activeTab: "cases", isSingleCell: true, hasPatients: true };
    expect(landsOnCohort({ ...b, dataset: sc })).toBe(false);
    expect(landsOnCohort({ ...b, dataset: { scDefaults: { homeCohort: true } } })).toBe(true);
  });
  it("opt-in cohort landing respects deep links, return and samples", () => {
    const base = { alreadyLanded: false, deepLinkTab: null, activeTab: "cases", isSingleCell: true, hasPatients: true };
    expect(landsOnCohort({ ...base, dataset: { id: "gbm-sc-clean", scDefaults: { homeCohort: true } } })).toBe(true);
    // back from a report to the search results: stays on the restored tab
    expect(landsOnCohort({ ...base, dataset: { id: "gbm-sc-clean", scDefaults: { homeCohort: true } }, returning: true })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { id: "droplet-hic", scDefaults: { homeSamples: true } } })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { scDefaults: { homeCohort: true } }, deepLinkTab: "cases" })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { scDefaults: { homeCohort: true } }, alreadyLanded: true })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { scDefaults: { homeCohort: true } }, isSingleCell: false })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { scDefaults: { homeCohort: true } }, hasPatients: false })).toBe(false);
  });
});
