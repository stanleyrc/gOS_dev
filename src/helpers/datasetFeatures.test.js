import { datasetFeature, landsOnCohort } from "./datasetFeatures";

describe("per-dataset feature flags", () => {
  it("are off unless the dataset sets them to true", () => {
    expect(datasetFeature(null, "trackBrowser")).toBe(false);
    expect(datasetFeature({ id: "gbm-sc" }, "trackBrowser")).toBe(false);
    expect(datasetFeature({ scDefaults: { trackBrowser: "yes" } }, "trackBrowser")).toBe(false);
    expect(datasetFeature({ scDefaults: { trackBrowser: true } }, "trackBrowser")).toBe(true);
  });
  it("single-cell datasets land on the cohort tab unless they open on their samples", () => {
    const base = { alreadyLanded: false, deepLinkTab: null, activeTab: "cases", isSingleCell: true, hasPatients: true };
    expect(landsOnCohort({ ...base, dataset: { id: "gbm-sc-clean" } })).toBe(true);
    // back from a report to the search results: stays on the restored tab
    expect(landsOnCohort({ ...base, dataset: { id: "gbm-sc-clean" }, returning: true })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: { id: "droplet-hic", scDefaults: { homeSamples: true } } })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: {}, deepLinkTab: "cases" })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: {}, alreadyLanded: true })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: {}, isSingleCell: false })).toBe(false);
    expect(landsOnCohort({ ...base, dataset: {}, hasPatients: false })).toBe(false);
  });
});
