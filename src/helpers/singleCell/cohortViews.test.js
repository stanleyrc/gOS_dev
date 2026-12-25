import { COHORT_VIEWS, COHORT_VIEW_GROUPS, cohortTabLayout, cohortView, datasetCohortViews, datasetShowsView, groupsOfViews, paperFigureLabel, resolveCohortView, startsGroup } from "./cohortViews";
import en from "../../translations/en/common.json";

describe("cohort views", () => {
  it("has unique keys in known groups, groups contiguous", () => {
    const keys = COHORT_VIEWS.map((v) => v.key);
    expect(new Set(keys).size).toBe(keys.length);
    COHORT_VIEWS.forEach((v) => expect(COHORT_VIEW_GROUPS).toContain(v.group));
    const order = COHORT_VIEWS.map((v) => v.group).filter((g, i, a) => i === 0 || a[i - 1] !== g);
    expect(order).toEqual(COHORT_VIEW_GROUPS);
  });
  it("leads with the paper's figure tabs, then the overview and the findings views", () => {
    expect(COHORT_VIEWS.slice(0, 3).map((v) => v.key)).toEqual(["paperfig1", "paperfig2", "paperfig3"]);
    const k = COHORT_VIEWS.findIndex((v) => v.group !== "paper");
    expect(COHORT_VIEWS.slice(k, k + 3).map((v) => v.key)).toEqual(["overview", "portrait", "reports"]);
    expect(paperFigureLabel("paperfigS1")).toBe("Fig S1");
    expect(paperFigureLabel("overview")).toBeNull();
    expect(paperFigureLabel("paperfigS16c")).toBe("Fig S16c");
  });
  it("shows the v7 figure tabs; the 11-09 supplements resolve from old links but get no tab", () => {
    const { viewsInGroup } = require("./cohortViews");
    const tabs = viewsInGroup("paper").map((v) => v.key);
    expect(tabs).toContain("paperfigS8");
    expect(tabs).toContain("paperfigS15");
    expect(tabs).not.toContain("paperfigV1");
    expect(resolveCohortView("paperfigV1")).toBe("paperfigV1");
  });
  it("leads the findings with the paper's story when the dataset has one, and keeps the earlier findings in one tab", () => {
    const { viewsInGroup } = require("./cohortViews");
    const plain = viewsInGroup("findings").map((v) => v.key);
    expect(plain).toEqual(["overview", "portrait", "reports", "story", "samples"]);
    expect(viewsInGroup("findings", { paperStory: true }).map((v) => v.key)).toEqual(["story", "overview", "portrait", "samples", "notinpaper"]);
    expect(resolveCohortView("reports")).toBe("reports");
  });
  it("derives the figure tabs from the manifest (current figures only, variants folded)", () => {
    const { paperTabsOf } = require("./cohortViews");
    const figs = [{ label: "Fig 1", group: "main" }, { label: "Fig 2", group: "main" }, { label: "Fig S10", group: "supplementary" }, { label: "Fig S10 method", group: "supplementary" },
      { label: "Fig S16c", group: "supplementary" }, { label: "Fig S1 (11-09)", group: "previous" }, { label: "Fig 1", group: "previous" }];
    expect(paperTabsOf(figs)).toEqual(["1", "2", "S10", "S16c"]);
    expect(paperTabsOf(null)[0]).toBe("1");
    const mixed = [{ label: "Fig 1", group: "main", explicitGroup: true }, { label: "Fig S8", group: "supplementary", explicitGroup: true }, { label: "Fig S1", group: "supplementary", explicitGroup: false }];
    expect(paperTabsOf(mixed)).toEqual(["1", "S8"]);
    expect(resolveCohortView("paperfigS12")).toBe("paperfigS12");
    expect(cohortView("paperfigS99").group).toBe("paper");
  });
  it("resolves unknown keys to the overview", () => {
    expect(resolveCohortView("qc")).toBe("qc");
    expect(resolveCohortView("nope")).toBe("overview");
    expect(resolveCohortView(null)).toBe("overview");
    expect(cohortView("nope").key).toBe("overview");
  });
  it("marks the first view of each group after the first", () => {
    expect(COHORT_VIEWS.filter((v) => startsGroup(v.key)).map((v) => v.key)).toEqual(["overview", "drivers", "treeshape", "rna", "events", "welcome"]);
  });
  it("every view and group has a label and a purpose", () => {
    const c = en.components["single-cell"].cohort;
    COHORT_VIEWS.forEach((v) => {
      expect([v.key, typeof c[`view-${v.key}`]]).toEqual([v.key, "string"]);
      expect([v.key, typeof c[`purpose-${v.key}`]]).toEqual([v.key, "string"]);
    });
    COHORT_VIEW_GROUPS.forEach((g) => expect(typeof c[`group-${g}`]).toBe("string"));
  });
});

describe("dataset cohort views", () => {
  it("keeps every view without a dataset list", () => {
    expect(datasetCohortViews({})).toBe(COHORT_VIEWS);
    expect(datasetCohortViews(null)).toBe(COHORT_VIEWS);
  });
  it("restricts to the listed known views, in order", () => {
    const v = datasetCohortViews({ cohortViews: ["samples", "nonsense", "amplicons", "overview"] });
    expect(v.map((x) => x.key)).toEqual(["samples", "amplicons", "overview"]);
    expect(groupsOfViews(v)).toEqual(["findings", "genome"]);
  });
});

describe("cohort tab layout (integration of dataset view lists with manifest paper tabs)", () => {
  it("keeps the full GBM layout and manifest paper tabs for datasets without a list", () => {
    const paper = cohortTabLayout(null, "paperfigS10", ["1", "2", "S10"]);
    expect(paper.groups).toEqual(COHORT_VIEW_GROUPS);
    expect(paper.activeGroup).toBe("paper");
    expect(paper.views).toEqual([{ key: "paperfig1", figure: "1" }, { key: "paperfig2", figure: "2" }, { key: "paperfigS10", figure: "S10" }]);
    expect(paper.firstView("paper")).toBe("paperfig1");
    const genome = cohortTabLayout({ id: "gbm-sc" }, "drivers", ["1"]);
    expect(genome.activeGroup).toBe("genome");
    expect(genome.views.map((v) => v.key)[0]).toBe("drivers");
    expect(genome.views.every((v) => v.figure === null)).toBe(true);
    expect(cohortTabLayout({ cohortViews: [] }, "overview").groups).toEqual(COHORT_VIEW_GROUPS);
  });
  it("shows only listed groups and views for datasets with a list", () => {
    const ds = { cohortViews: ["overview", "samples", "amplicons", "methods"] };
    const l = cohortTabLayout(ds, "amplicons", ["1", "2"]);
    expect(l.groups).toEqual(["findings", "genome", "guide"]);
    expect(l.activeGroup).toBe("genome");
    expect(l.views).toEqual([{ key: "amplicons", figure: null }]);
    expect(l.firstView("findings")).toBe("overview");
    expect(cohortTabLayout(ds, "paperfig1").activeGroup).toBe("findings");
  });
  it("decides which views a dataset can show", () => {
    expect(datasetShowsView(null, "paperfigS99")).toBe(true);
    expect(datasetShowsView(null, "nope")).toBe(false);
    expect(datasetShowsView({ cohortViews: ["samples"] }, "samples")).toBe(true);
    expect(datasetShowsView({ cohortViews: ["samples"] }, "overview")).toBe(false);
  });
});

describe("cohort tab layout with hidden paper figures (scDefaults.noPaperFigures)", () => {
  it("drops the paper group and moves off paper tabs", () => {
    const l = cohortTabLayout(null, "paperfig2", ["1", "2"], { hidePaper: true });
    expect(l.groups).toEqual(COHORT_VIEW_GROUPS.filter((g) => g !== "paper"));
    expect(l.activeGroup).toBe("findings");
    expect(l.views[0].key).toBe("overview");
    const g = cohortTabLayout(null, "drivers", ["1"], { hidePaper: true });
    expect(g.activeGroup).toBe("genome");
    expect(cohortTabLayout(null, "drivers", ["1"]).groups).toEqual(COHORT_VIEW_GROUPS);
  });
});
