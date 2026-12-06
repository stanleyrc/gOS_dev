import { cardFullText, mixedNormalization, normalizationNoteOf, normalizationOf, normalizationShortOf, reportNormalization, withNormalization } from "./coverageNormalization";
import { pickerTree } from "./singleCell/trackBrowser/graphPicker";
import { rowLabel } from "./singleCell/trackBrowser/heatmapView";
import { unitsFromCells } from "./singleCell/trackBrowser/trackSpec";

describe("coverage normalization flag", () => {
  test("normalizationOf / normalizationNoteOf trim and return null when absent", () => {
    expect(normalizationOf({ normalization: "  GC/map, no PON " })).toBe("GC/map, no PON");
    expect(normalizationOf({ normalization: "" })).toBeNull();
    expect(normalizationOf({})).toBeNull();
    expect(normalizationOf(null)).toBeNull();
    expect(normalizationNoteOf({ normalization_note: "fragCounter + dryclean" })).toBe("fragCounter + dryclean");
  });

  test("reportNormalization: metadata.json first, else the case-list record of the report", () => {
    const records = [
      { pair: "A", normalization: "ratio (old)", normalization_note: "cell / N-D ratio" },
      { pair: "B" },
    ];
    expect(reportNormalization({ normalization: "unknown" }, records, "A")).toEqual({ value: "unknown", note: null });
    expect(reportNormalization({}, records, "A")).toEqual({ value: "ratio (old)", note: "cell / N-D ratio" });
    expect(reportNormalization({ pair: "A" }, records, undefined)).toEqual({ value: "ratio (old)", note: "cell / N-D ratio" });
    expect(reportNormalization({}, records, "B")).toBeNull();
    expect(reportNormalization({}, undefined, "A")).toBeNull();
  });

  test("mixedNormalization: more than one value (missing counts as its own value)", () => {
    expect(mixedNormalization([{ normalization: "x" }, { normalization: "x" }])).toBe(false);
    expect(mixedNormalization([{ normalization: "x" }, { normalization: "y" }])).toBe(true);
    expect(mixedNormalization([{ normalization: "x" }, {}])).toBe(true);
    expect(mixedNormalization([])).toBe(false);
  });

  test("withNormalization appends in brackets unless the label already names it", () => {
    expect(withNormalization("WGS 2D6", "GC/map + dryclean (nf-gos default hg38 PON)")).toBe("WGS 2D6 [GC/map + dryclean (nf-gos default hg38 PON)]");
    expect(withNormalization("PB all, ratio (old)", "Ratio (old)")).toBe("PB all, ratio (old)");
    expect(withNormalization("SC01", null)).toBe("SC01");
    expect(withNormalization("", "unknown")).toBe("[unknown]");
  });

  test("picker labels and heatmap row labels carry the flag only when the graphs differ", () => {
    const cells = [
      { cell_id: "ag_HG008-T", label: "Bulk T", clone_id: "Bulk", graph_type: "Bulk WGS", normalization: "GC/map + dryclean (nf-gos default hg38 PON)" },
      { cell_id: "ag_PB_all", label: "PB all cells", clone_id: "PB", graph_type: "Pseudobulk", normalization: "ratio (old)", ploidy: 1.46 },
    ];
    const units = unitsFromCells(cells);
    expect(units.list[1].normalization).toBe("ratio (old)");
    const typeById = new Map(cells.map((c) => [c.cell_id, c.graph_type]));
    const tree = pickerTree(units.list, typeById, { types: ["Bulk WGS", "Pseudobulk"] });
    expect(tree[1].children[0].title).toBe("PB all cells [ratio (old)]");
    expect(rowLabel(cells[1], "ag_PB_all", true)).toBe("PB all cells [ratio (old)] · ψ 1.46");
    expect(rowLabel(cells[1], "ag_PB_all")).toBe("PB all cells · ψ 1.46");
    // one normalization for every graph: labels unchanged
    const same = cells.map((c) => ({ ...c, normalization: "x" }));
    const tree2 = pickerTree(unitsFromCells(same).list, typeById, { types: ["Bulk WGS", "Pseudobulk"] });
    expect(tree2[1].children[0].title).toBe("PB all cells");
    // records without the field: no key on the unit
    expect("normalization" in unitsFromCells([{ cell_id: "a" }]).list[0]).toBe(false);
  });

  test("short form: used in tags, and a label naming either form is left alone", () => {
    const rec = { normalization: "GC/map + dryclean (nf-gos default hg38 PON)", normalization_short: "dryclean (nf-gos PON)" };
    expect(normalizationShortOf(rec)).toBe("dryclean (nf-gos PON)");
    expect(normalizationShortOf({ normalization: "ratio (old)" })).toBe("ratio (old)");
    expect(withNormalization("Bulk T", rec.normalization, rec.normalization_short)).toBe("Bulk T [dryclean (nf-gos PON)]");
    expect(withNormalization("Bulk T · dryclean (nf-gos PON)", rec.normalization, rec.normalization_short)).toBe("Bulk T · dryclean (nf-gos PON)");
    const cells = [
      { cell_id: "a", label: "PB all cells · ratio (old) · 97 c", graph_type: "Pseudobulk", normalization: "ratio (old)" },
      { cell_id: "b", label: "Bulk T", graph_type: "Bulk WGS", ...rec },
    ];
    const units = unitsFromCells(cells).list;
    const tree = pickerTree(units, new Map(cells.map((c) => [c.cell_id, c.graph_type])), { types: ["Bulk WGS", "Pseudobulk"] });
    expect(tree.map((t) => t.children[0].title)).toEqual(["Bulk T [dryclean (nf-gos PON)]", "PB all cells · ratio (old) · 97 c"]);
    expect(rowLabel(cells[1], "b", true)).toBe("Bulk T [dryclean (nf-gos PON)]");
  });

  test("cardFullText: the whole card text for its title= tooltip", () => {
    expect(cardFullText({ pair: "HG008_all_graphs", tumor_type: "HG008 · bulk + clones", normalization: "mixed (per graph)" }, "All graphs"))
      .toBe("All graphs · HG008 · bulk + clones · coverage normalization: mixed (per graph)");
    expect(cardFullText({ pair: "X", tumor_type: "GBM", disease: "gbm" }, "X")).toBe("X · GBM");
    expect(cardFullText(null, "Y")).toBe("Y");
  });
});
