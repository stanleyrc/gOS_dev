import { excludedCellIds, mergePrecomputeIntoCells } from "./precompute";
import {
  DEFAULT_COV_QC,
  covQcCounts,
  covQcFailedIds,
  covQcStatus,
  datasetThresholds,
  effectiveThresholds,
  hideLowQcFromSearch,
  resolveThresholds,
  thresholdsFromSearch,
  withCovQcFields,
  withCovQcSearch,
  withQcColumn,
} from "./cellQc";

// synthetic cells for the test only
const good = { cell_id: "a", qc_mapd: 0.08, qc_zero_bin_frac: 0.002, qc_cn0_frac: 0, qc_seg_per_gb: 40 };
const noisy = { cell_id: "b", qc_mapd: 0.5, qc_zero_bin_frac: 0.002, qc_cn0_frac: 0, qc_seg_per_gb: 40 };
const dropout = { cell_id: "c", qc_mapd: 0.1, qc_zero_bin_frac: 0.4, qc_cn0_frac: 0.9, qc_seg_per_gb: 10 };
const noMetrics = { cell_id: "d" };

describe("coverage QC", () => {
  it("passes good cells and lists every failing reason", () => {
    expect(covQcStatus(good)).toEqual({ has: true, pass: true, reasons: [] });
    expect(covQcStatus(noisy).reasons).toEqual(["noisy coverage"]);
    expect(covQcStatus(dropout).reasons).toEqual(["coverage dropout", "CN 0 over much of the genome"]);
  });
  it("never fails cells without metrics", () => {
    expect(covQcStatus(noMetrics)).toEqual({ has: false, pass: true, reasons: [] });
    expect([...covQcFailedIds([good, noisy, dropout, noMetrics])].sort()).toEqual(["b", "c"]);
  });
  it("follows edited thresholds", () => {
    expect(covQcFailedIds([good, noisy], { mapd: 0.05 }).size).toBe(2);
    expect(covQcFailedIds([good, noisy], { mapd: 0.9 }).size).toBe(0);
    expect(covQcCounts([good, noisy, dropout], { mapd: 0.05 })).toMatchObject({ mapd: 3, zero: 1, cn0: 1 });
  });
  it("ignores unknown or non-numeric thresholds", () => {
    expect(resolveThresholds({ bogus: 1, mapd: "x" })).toEqual(DEFAULT_COV_QC);
  });
  it("adds the QC annotation fields only when metrics exist", () => {
    const cells = [good, noisy];
    const out = withCovQcFields(cells);
    expect(out.map((c) => c.QC)).toEqual(["pass", "fail"]);
    expect(out[1]["QC reason"]).toBe("noisy coverage");
    const bare = [noMetrics];
    expect(withCovQcFields(bare)).toBe(bare);
  });
  it("reads and writes the URL", () => {
    expect(hideLowQcFromSearch("?hidelowqc=1&tab=7")).toBe(true);
    expect(hideLowQcFromSearch("?hidelowqc=0")).toBe(false);
    expect(hideLowQcFromSearch("?tab=7")).toBeNull();
    expect(thresholdsFromSearch("?qcthr=mapd:0.3,bogus:1,zero:x")).toEqual({ mapd: 0.3 });
    expect(thresholdsFromSearch("?tab=7")).toBeNull();
    expect(withCovQcSearch("?tab=7", true)).toBe("?tab=7&hidelowqc=1");
    expect(withCovQcSearch("?tab=7", true, { mapd: 0.3 })).toBe("?tab=7&hidelowqc=1&qcthr=mapd%3A0.3");
    expect(withCovQcSearch("?tab=7&hidelowqc=1&qcthr=mapd:0.3", false)).toBe("?tab=7&hidelowqc=0");
  });
  it("feeds the global cell filter only when the toggle is on", () => {
    const cells = [good, noisy, dropout, noMetrics];
    expect([...excludedCellIds(cells, [], [])]).toEqual([]);
    expect([...excludedCellIds(cells, [], [], { on: false })]).toEqual([]);
    expect([...excludedCellIds(cells, [], ["a"], { on: true })].sort()).toEqual(["a", "b", "c"]);
    expect([...excludedCellIds(cells, [], [], { on: true, thresholds: { mapd: 0.9, zero: 0.9, cn0: 0.99 } })]).toEqual([]);
  });
  it("adds the QC strip once, only when it varies", () => {
    expect(withQcColumn(["state", "gone"], ["state", "QC"])).toEqual(["state", "QC"]);
    expect(withQcColumn(["QC"], ["QC"])).toEqual(["QC"]);
    expect(withQcColumn(["state"], ["state"])).toEqual(["state"]);
  });
  it("merges precompute/cell_qc.json rows into cells without overriding their own qc_ fields", () => {
    const cells = [{ cell_id: "a", clone_id: "C1" }, { cell_id: "b", qc_mapd: 0.9 }, { cell_id: "z" }];
    const covQc = { cells: [{ cell_id: "a", qc_mapd: 0.1, qc_pass: true, other: 1 }, { cell_id: "b", qc_mapd: 0.2 }] };
    const out = mergePrecomputeIntoCells(cells, { covQc });
    expect(out[0]).toMatchObject({ qc_mapd: 0.1, qc_pass: true });
    expect(out[0].other).toBeUndefined();
    expect(out[1].qc_mapd).toBe(0.9);
    expect(out[2]).toEqual({ cell_id: "z" });
  });
});

describe("per-dataset coverage QC thresholds (brief 113a)", () => {
  const mid = { cell_id: "m", qc_mapd: 0.3, qc_zero_bin_frac: 0.002, qc_cn0_frac: 0, qc_seg_per_gb: 40 };
  it("reads qc_thresholds from the dataset, the report record winning, known keys only", () => {
    expect(datasetThresholds({ qc_thresholds: { mapd: 0.35, bogus: 1 } }, {})).toEqual({ mapd: 0.35 });
    expect(datasetThresholds({ qc_thresholds: { mapd: 0.35 } }, { qc_thresholds: { mapd: 0.3, zero: "0.1" } })).toEqual({ mapd: 0.3, zero: 0.1 });
    expect(datasetThresholds({}, {})).toBeNull();
    expect(datasetThresholds(null, undefined)).toBeNull();
  });
  it("edits and links win over the dataset defaults; no defaults keeps DEFAULT_COV_QC", () => {
    expect(effectiveThresholds(null, null)).toBeNull();
    expect(resolveThresholds(effectiveThresholds({ mapd: 0.35 }, null)).mapd).toBe(0.35);
    expect(resolveThresholds(effectiveThresholds({ mapd: 0.35 }, { mapd: 0.2 })).mapd).toBe(0.2);
    expect(covQcStatus(mid, effectiveThresholds({ mapd: 0.35 }, null)).pass).toBe(true);
    expect(covQcStatus(mid, effectiveThresholds(null, null)).pass).toBe(false);
  });
  it("links carry only thresholds that differ from the dataset's defaults", () => {
    expect(withCovQcSearch("", true, null, { mapd: 0.35 })).toBe("?hidelowqc=1");
    expect(withCovQcSearch("", true, { mapd: 0.2 }, { mapd: 0.35 })).toBe("?hidelowqc=1&qcthr=mapd%3A0.2");
    expect(withCovQcSearch("", true, null, null)).toBe("?hidelowqc=1");
  });
});
