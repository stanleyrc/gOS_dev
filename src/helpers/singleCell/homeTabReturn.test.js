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

describe("report history", () => {
  const { reportHistoryMode, poppedOutOfReport } = require("./homeTabReturn");
  it("pushes only when a report opens from the list", () => {
    expect(reportHistoryMode("https://x/?dataset=d&scview=overview", "R1")).toBe("push");
    expect(reportHistoryMode("https://x/?dataset=d&report=R1", "R2")).toBe("replace");
    expect(reportHistoryMode("https://x/?dataset=d&report=R1", "R1")).toBe("replace");
    expect(reportHistoryMode("https://x/?dataset=d&report=R1", null)).toBe("replace");
  });
  it("back to a URL without a report closes the open report", () => {
    expect(poppedOutOfReport("https://x/?dataset=d", "R1")).toBe(true);
    expect(poppedOutOfReport("https://x/?dataset=d&report=R1", "R1")).toBe(false);
    expect(poppedOutOfReport("https://x/?dataset=d", null)).toBe(false);
  });
});
