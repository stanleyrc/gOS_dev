import { confirmReportOpened, markBackToResults, noteHomeTabLeft, peekReturnTab, takeReturnTab } from "./homeTabReturn";

describe("homeTabReturn", () => {
  afterEach(() => takeReturnTab());
  it("list -> report -> back (browser back button): the tab the list was on, once", () => {
    noteHomeTabLeft("cases");
    confirmReportOpened();
    expect(takeReturnTab()).toBe("cases");
    expect(takeReturnTab()).toBeNull();
  });
  it("the breadcrumb always returns to Patients", () => {
    noteHomeTabLeft("singleCellCohort");
    confirmReportOpened();
    markBackToResults();
    expect(takeReturnTab()).toBe("cases");
  });
  it("a list unmount without a report (dataset reload) restores nothing", () => {
    noteHomeTabLeft("cases");
    expect(takeReturnTab()).toBeNull();
    noteHomeTabLeft("cases");
    takeReturnTab();
    confirmReportOpened();
    expect(peekReturnTab()).toBeNull();
  });
  it("ignores unknown tabs", () => {
    noteHomeTabLeft("nope");
    confirmReportOpened();
    expect(peekReturnTab()).toBeNull();
  });
});
