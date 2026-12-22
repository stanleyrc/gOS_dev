import { abRows, combineBins, decodeU16, diffStep, graphShapes, layerNote, layerReader, layerTag, nullsLast, parseGraphAb, placeDomain, placesFor, sharedTop, sliceOf, summaryLine, viewsFromSearch, viewsToSearch } from "./graphAb";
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

test("fine windows replace the genome-wide bins they cover, without gaps or overlaps", () => {
  const { index, src, col } = combineBins(level, windows, chromoBins);
  const spans = Array.from(index.sorted).map((b) => [index.gStart[b], index.gEnd[b]]);
  for (let i = 1; i < spans.length; i += 1) expect(spans[i][0]).toBe(spans[i - 1][1] + 1);
  expect(spans[0][0]).toBe(1);
  expect(spans[spans.length - 1][1]).toBe(1500);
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

test("graph shapes: telomeres are not loose ends", () => {
  const g = {
    intervals: [
      { iid: 1, chromosome: "1", startPoint: 1, endPoint: 400, y: 2 },
      { iid: 2, chromosome: "1", startPoint: 401, endPoint: 1000, y: 9 },
      { iid: 3, chromosome: "2", startPoint: 1, endPoint: 500, y: 2 },
    ],
    connections: [
      { type: "LOOSE", source: -1, weight: 2 }, { type: "LOOSE", source: 2, weight: 9 }, { type: "LOOSE", source: -2, weight: 5 },
      { type: "ALT", source: 1, sink: -3, weight: 3, title: "TRA-like" }, { type: "REF", source: 1, sink: -2, weight: 2 },
    ],
  };
  const s = graphShapes(g, chromoBins);
  expect(s.loose).toHaveLength(1);
  expect(s.loose[0]).toMatchObject({ chr: "1", pos: 401, copies: 5, right: false, cn: 9 });
  expect(s.alts[0]).toMatchObject({ a: { pos: 400 }, b: { chr: "2", pos: 1 }, cn: 3 });
  expect(sharedTop([s, null], null, [[1, 300]])).toBe(4);
  expect(sharedTop([s, null], null, [[1, 1000]])).toBe(10);
  expect(sharedTop([s], { x: [10, 20, 30], y: [30, 30, 30] }, [[1, 1000]])).toBe(40);
  expect(sliceOf([10, 20, 30], [15, 30])).toEqual([1, 2]);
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
