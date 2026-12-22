import { abRows, byChange, cellsFromSearch, cellsToSearch, cnDiff, combineBins, decodeU16, diffStep, filterRows, layerNote, layerReader, layerTag, nullsLast, parseGraphAb, placeDomain, placesFor, rowFilterFromSearch, rowFilterToSearch, stripColumns, graphSets, reportSearch, summaryLine, viewsFromSearch, viewsToSearch } from "./graphAb";
import { genomicColumnLookup } from "./matrix";
import { getDetailTabAvailability } from "../detailTabAvailability";

// synthetic genome: chr1 1-1000, chr2 1-500
const chromoBins = { 1: { startPoint: 1, endPoint: 1000, startPlace: 0, endPlace: 1000 }, 2: { startPoint: 1, endPoint: 500, startPlace: 1000, endPlace: 1500 } };
const level = { bin_size: 100, n_bins: 15, chromosomes: [{ chr: "1", first_bin: 0, n_bins: 10 }, { chr: "2", first_bin: 10, n_bins: 5 }] };
const windows = [{ name: "w", chr: "chr1", start: 251, end: 350, bin_size: 10, n_bins: 10 }];

const raw = {
  patient: "SYN", updated: "2026-01-01T00:00:00",
  layers: [{ id: "A", label: "in use" }, { id: "B", label: "new", status: "test" }],
  cells: {
    c1: { A: { file: "ab/A/c1.json", loose: 10, depth_err: 3, gap_first: 0.01, gap_last: 0, solved: true }, B: { file: "ab/B/c1.json", loose: 4, depth_err: 1, solved: false }, same: false, verdict: "better" },
    c2: { A: { file: "ab/A/c2.json", loose: 2, depth_err: null }, B: null, b_missing: "not fitted yet" },
  },
  summary: { n: 2, better: 1, same: 0, worse: 0 },
};

test("graph_ab.json: a missing B stays missing with its reason, unknown numbers are null", () => {
  const ab = parseGraphAb(raw);
  expect(ab.cells.get("c2")).toMatchObject({ B: null, bMissing: "not fitted yet", verdict: null });
  expect(ab.cells.get("c2").A.depthErr).toBeNull();
  expect(ab.cells.get("c1").B.scale).toBe(1);
  expect(ab.cells.get("c1").B.note).toBe("");
  const noted = parseGraphAb({ cells: { c: { A: null, B: { ploidy_note: "ploidy corrected 2 to 4", pending: "being solved longer" } } } }).cells.get("c");
  expect(noted.B.note).toBe("ploidy corrected 2 to 4; being solved longer");
  expect(noted.B.pending).toBe(true);
  expect(ab.cells.get("c1").B.pending).toBe(false);
  expect(noted.A).toBeNull();
  expect(summaryLine({ n: 3, better: 3, pending: 2 })).toBe("3 cells: 3 better, 0 same, 0 worse. 2 are first solves, still being solved longer.");
  const rows = abRows(ab.cells, ["c2", "x", "c1"]);
  expect(rows.map((r) => [r.id, r.dLoose, r.dDepth])).toEqual([["c2", null, null], ["c1", -6, -2]]);
  expect(summaryLine(ab.summary)).toBe("2 cells: 1 better, 0 same, 0 worse, 1 without a comparison.");
  expect(layerTag(ab.layers.B)).toBe("B: Test graphs, not the final refit");
  expect(layerTag({ status: "final" })).toBeNull();
  expect(layerTag({ status: "refit, not installed" })).toBe("B: refit, not installed");
  expect(layerNote({ note: "Test graphs, not the final refit: one step added." })).toBe("One step added.");
  expect(() => parseGraphAb({})).toThrow();
});

test("checkbox state in the URL", () => {
  expect(viewsFromSearch("?tab=22")).toEqual(["A", "B"]);
  expect(viewsFromSearch("?abshow=D,A")).toEqual(["A", "D"]);
  expect(viewsToSearch("?tab=22&abshow=D", ["B", "A"])).toBe("?tab=22");
  expect(viewsFromSearch(viewsToSearch("?tab=22", []))).toEqual([]);
});

test("selected cells and the table filter in the URL", () => {
  const s = cellsToSearch("?tab=22&abshow=D", "P1", ["P1_r1_a", "P1_r2_b", "other"]);
  expect(cellsFromSearch(s, "P1")).toEqual(["P1_r1_a", "P1_r2_b"]);
  expect(cellsFromSearch(s, "P2")).toEqual([]);
  expect(cellsToSearch(s, "P1", [])).toBe("?tab=22&abshow=D");
  expect(rowFilterFromSearch(rowFilterToSearch("?tab=22", "worse"))).toBe("worse");
  expect(rowFilterFromSearch("?abrows=x")).toBe("all");
  expect(rowFilterToSearch("?tab=22&abrows=worse", "all")).toBe("?tab=22");
});

test("table: largest change first in either direction, cells without B last", () => {
  const rows = [
    { id: "noB", k: 0, B: null, dDepth: null, dLoose: null, verdict: null },
    { id: "small", k: 1, B: {}, dDepth: 0.2, dLoose: 0, verdict: "same" },
    { id: "gain", k: 2, B: {}, dDepth: -3, dLoose: 0, verdict: "better" },
    { id: "loss", k: 3, B: {}, dDepth: 5, dLoose: 0, verdict: "worse" },
    { id: "loose", k: 4, B: {}, dDepth: -0.2, dLoose: -40, verdict: "same" },
  ];
  expect(byChange(rows).map((r) => r.id)).toEqual(["loss", "gain", "loose", "small", "noB"]);
  expect(filterRows(rows, "worse").map((r) => r.id)).toEqual(["loss"]);
  expect(filterRows(rows, "none").map((r) => r.id)).toEqual(["noB"]);
  expect(filterRows(rows, "all")).toHaveLength(5);
});

test("difference: a graph fitted at another ploidy is brought to the scale of A first", () => {
  expect(cnDiff(2, 5, { scale: 1 })).toBe(3);
  expect(cnDiff(166, 339, { scale: 2 })).toBe(4);
  expect(cnDiff(2, 4, { scale: 2 })).toBe(0);
  expect(cnDiff(2, NaN, null)).toBeNaN();
});

test("the two refits of a tumor share their cells and the page state", () => {
  expect(graphSets("P1_x_setb").map((s) => [s.report, s.current])).toEqual([["P1_x", false], ["P1_x_setb", true]]);
  expect(graphSets("P1_x").map((s) => s.current)).toEqual([true, false]);
  const search = cellsToSearch("?report=P1_x_setb&location=1:1-9", "P1_x_setb", ["P1_x_c1"]);
  expect(new URLSearchParams(search).get("abcells")).toBe("P1_x:c1");
  const other = reportSearch(search, "P1_x");
  expect(new URLSearchParams(other).get("report")).toBe("P1_x");
  expect(new URLSearchParams(other).get("location")).toBe("1:1-9");
  expect(cellsFromSearch(other, "P1_x")).toEqual(["P1_x_c1"]);
  expect(cellsFromSearch(other, "P1_x_setb")).toEqual(["P1_x_c1"]);
});

test("bars beside the tree: spans follow each other, ploidy bars are three strips wide", () => {
  expect(stripColumns(["ploidyA", "ploidyB", "state"], 12, 84)).toEqual([[0, 36], [36, 72], [72, 84]]);
  expect(stripColumns(["state", "ploidyB"], 12 * 1.25, 60)).toEqual([[0, 15], [15, 60]]);
});

test("fine windows replace the genome-wide bins they cover, without gaps or overlaps", () => {
  const { index, src, col } = combineBins(level, windows, chromoBins);
  const spans = Array.from(index.sorted).map((b) => [index.gStart[b], index.gEnd[b]]);
  for (let i = 1; i < spans.length; i += 1) expect(spans[i][0]).toBe(spans[i - 1][1] + 1);
  expect(spans[0][0]).toBe(1);
  expect(spans[spans.length - 1][1]).toBe(1500);
  // no pixel falls between two adjacent bins
  expect(Array.from(genomicColumnLookup(index, [[1, 1500]], 997).cols)).not.toContain(-1);
  const genome = Uint16Array.from({ length: 30 }, (_, i) => i);
  const fine = Uint16Array.from({ length: 20 }, (_, i) => 100 + i);
  fine[13] = 65535;
  const read = layerReader({ src, col }, { genome, windows: [fine] }, 15, windows);
  const at = (row, g) => read(row, Array.from(index.gStart).findIndex((s, k) => g >= s && g <= index.gEnd[k]));
  expect(at(0, 240)).toBe(2); // left of the window: 100 kb-level bin 2
  expect(at(0, 255)).toBe(100);
  expect(at(1, 355)).toBe(18); // right part of bin 3, row 1
  expect(at(1, 285)).toBeNaN(); // no value
  expect(at(-1, 255)).toBeNaN();
  expect(at(1, 1450)).toBe(29);
});

test("matrix size is checked", () => {
  expect(decodeU16(new ArrayBuffer(12), 2, 3)).toHaveLength(6);
  expect(() => decodeU16(new ArrayBuffer(10), 2, 3)).toThrow(/expected 12/);
});

test("difference steps are symmetric with a neutral zero", () => {
  expect(diffStep(0).color).toBe("#EDEDED");
  expect(diffStep(1).label).toBe("+1, +2");
  expect(diffStep(-1).label).toBe("-2, -1");
  expect(diffStep(-3).label).toBe("-5 to -3");
  expect(diffStep(-21).label).toBe("-21 or less");
  expect(diffStep(-20).label).toBe("-20 to -6");
  expect(diffStep(21).label).toBe("+21 or more");
});

test("places and sorting", () => {
  expect(placesFor("MGH304_v1", [{ label: "CDK4", chr: "12", start: 1, end: 2 }, { name: "egfr", chr: "chr7", start: 1, end: 2 }]).map((p) => p.label)).toEqual(["CDK4", "egfr"]);
  expect(placeDomain({ chr: "2", start: 10, end: 20 }, chromoBins)).toEqual([1010, 1020]);
  expect(placeDomain({ chr: "9", start: 10, end: 20 }, chromoBins)).toBeNull();
  const cmp = nullsLast((x) => x);
  expect([3, null, 1].sort((a, b) => cmp(a, b, "ascend"))).toEqual([1, 3, null]);
  expect([3, null, 1].sort((a, b) => -cmp(a, b, "descend"))).toEqual([3, 1, null]);
});

test("the tab exists only for datasets that ask for it", () => {
  const SingleCell = { patient: { caseReportId: "p" }, missing: false, cells: [{}] };
  expect(getDetailTabAvailability({ SingleCell, Settings: { dataset: { scDefaults: { graphAb: true } } } })[22]).toBe(true);
  expect(getDetailTabAvailability({ SingleCell, Settings: { dataset: {} } })[22]).toBe(false);
});
