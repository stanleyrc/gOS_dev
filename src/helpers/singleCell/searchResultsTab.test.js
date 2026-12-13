import { searchChanged, shouldShowResultsTab } from "./searchResultsTab";

const base = { page: 1, per_page: 50, texts: "", orderId: 1, operator: "OR", dedupe: 1 };
const cohort = { activeTab: "singleCellCohort" };

describe("shouldShowResultsTab", () => {
  it("switches to Patients on a header text search or a filter change from another tab", () => {
    expect(shouldShowResultsTab(base, { ...base, texts: "P1" }, cohort)).toBe(true);
    expect(shouldShowResultsTab(base, { ...base, tumor_type: ["GBM"] }, cohort)).toBe(true);
    // a saved search applying filters
    expect(shouldShowResultsTab(base, { ...base, texts: "P2", disease: ["x"] }, cohort)).toBe(true);
  });
  it("does not switch on load, paging, the dedupe switch or the data-type facet", () => {
    expect(shouldShowResultsTab(base, { ...base, texts: "P1" }, { ...cohort, reloading: true })).toBe(false);
    expect(shouldShowResultsTab(base, { ...base, page: 2, orderId: 3 }, cohort)).toBe(false);
    expect(shouldShowResultsTab(base, { ...base, dedupe: 0, range: [0, 1] }, cohort)).toBe(false);
    expect(shouldShowResultsTab(base, { ...base, data_type: ["sc_dna_pta"] }, cohort)).toBe(false);
    expect(shouldShowResultsTab(base, { ...base }, cohort)).toBe(false);
  });
  it("does nothing when already on Patients", () => {
    expect(shouldShowResultsTab(base, { ...base, texts: "P1" }, { activeTab: "cases" })).toBe(false);
  });
});

describe("searchChanged", () => {
  it("treats empty values alike", () => {
    expect(searchChanged({ texts: "", a: [] }, { texts: undefined, a: null })).toBe(false);
    expect(searchChanged({ texts: "" }, { texts: "x" })).toBe(true);
  });
});
