import {
  NO_ROWS, domainsToWindows, isolateForPick, readView, rowBands, rowLabel, sameDomains, sameIsolate, showsHeatmap, showsTracks, toggleType, typeCounts, windowsToDomains,
} from "./heatmapView";

const chromoBins = { 1: { startPlace: 1, endPoint: 1000 }, 2: { startPlace: 1001, endPoint: 500 } };

describe("graph heatmap view (brief 37)", () => {
  it("reads the view switch", () => {
    expect(readView("")).toBe("both");
    expect(readView("?tbview=heatmap")).toBe("heatmap");
    expect(readView("?tbview=nonsense")).toBe("both");
    expect(showsHeatmap("both") && showsTracks("both")).toBe(true);
    expect(showsTracks("heatmap")).toBe(false);
    expect(showsHeatmap("tracks")).toBe(false);
  });
  it("turns a pick into the heatmap's show-only list", () => {
    expect(isolateForPick("P", ["a", "b"], false)).toEqual({ patient: "P", cells: ["a", "b"], source: "graph_picker" });
    expect(isolateForPick("P", [], false).cells).toEqual([NO_ROWS]);
    expect(isolateForPick("P", ["a"], true)).toBeNull();
    expect(sameIsolate({ patient: "P", cells: ["a"] }, { patient: "P", cells: ["a"], source: "x" })).toBe(true);
    expect(sameIsolate(null, null)).toBe(true);
    expect(sameIsolate(null, { patient: "P", cells: [] })).toBe(false);
  });
  it("shares the locus between windows and domains", () => {
    const w = [{ chrom: "2", start: 100, end: 450 }];
    const d = windowsToDomains(chromoBins, w);
    expect(d).toEqual([[1101, 1451]]);
    expect(domainsToWindows(chromoBins, d)).toEqual(w);
    expect(domainsToWindows(chromoBins, [[1, 1500]])).toBeNull(); // genome-wide: tracks keep their locus
    expect(domainsToWindows(chromoBins, [])).toBeNull();
    expect(sameDomains([[1, 10]], [[2, 11]])).toBe(true);
    expect(sameDomains([[1, 10]], [[1, 20]])).toBe(false);
  });
  it("labels rows with name and ploidy", () => {
    expect(rowLabel({ label: "WGS 2D6", ploidy: 1.5 }, "ag_x")).toBe("WGS 2D6 · ψ 1.50");
    expect(rowLabel({}, "SC15")).toBe("SC15");
    expect(rowLabel({ cell_id: "c", ploidy: "n/a" })).toBe("c");
  });
  it("finds bands of rows (type separators, group labels)", () => {
    const type = { a: "Bulk", b: "Clone", c: "Clone", d: "Cell" };
    expect(rowBands(["a", "b", "c", "d"], (id) => type[id])).toEqual([
      { value: "Bulk", start: 0, end: 0 },
      { value: "Clone", start: 1, end: 2 },
      { value: "Cell", start: 3, end: 3 },
    ]);
  });
  it("toggles a whole type in the pick", () => {
    const tree = [{ value: "t:Bulk", title: "Bulk (1)" }, { value: "t:Cells", title: "Cells (119)" }];
    expect(typeCounts(tree)).toEqual([{ type: "Bulk", key: "t:Bulk", n: 1 }, { type: "Cells", key: "t:Cells", n: 119 }]);
    const all = tree.map((t) => t.value);
    expect(toggleType(["u:x"], "t:Cells", ["g:C1", "u:x"], all)).toEqual(["t:Cells"]);
    expect(toggleType(["t:Bulk", "t:Cells"], "t:Cells", ["u:x"], all)).toEqual(["t:Bulk"]);
    expect(toggleType(null, "t:Bulk", [], all)).toEqual(["t:Cells"]);
  });
});
