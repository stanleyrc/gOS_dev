import { cellsUrl, selectionGroupName, selectionUrl, SINGLE_CELL_TAB } from "./selectionLink";
import { decodeGroups } from "./savedGroups";

const OPTS = { search: "?dataset=gbm-sc&scview=figures&figmode=interactive&figpanel=amplicon-classes", pathname: "/gos" };
const params = (url) => new URLSearchParams(url.slice(url.indexOf("?")));

describe("selectionGroupName", () => {
  it("adds the count to a label that lacks one", () => {
    expect(selectionGroupName("EGFR carriers", 12)).toBe("EGFR carriers (12 cells)");
  });
  it("does not add a second count to a label that already states one", () => {
    expect(selectionGroupName("41 EGFR cells, CN 10-60", 41)).toBe("41 EGFR cells, CN 10-60");
  });
  it("is singular for one cell", () => {
    expect(selectionGroupName("one cell", 1)).toBe("one cell (1 cell)");
  });
  it("falls back to the patient when there is no label", () => {
    expect(selectionGroupName(null, 3, "MGH303")).toBe("3 cells (MGH303)");
  });
});

describe("cellsUrl", () => {
  it("opens the patient's Single-Cell tab and carries the cells as a saved group", () => {
    const p = params(cellsUrl("MGH303", ["c1", "c2"], "CI2 cells", OPTS));
    expect(p.get("report")).toBe("MGH303");
    expect(p.get("tab")).toBe(SINGLE_CELL_TAB);
    expect(p.get("scsel")).toBe("CI2 cells");
    expect(decodeGroups(p.get("scgroups"))).toEqual({ MGH303: [{ name: "CI2 cells", cells: ["c1", "c2"] }] });
  });

  it("keeps the dataset but drops the figure-view params", () => {
    const p = params(cellsUrl("MGH303", ["c1"], "x", OPTS));
    expect(p.get("dataset")).toBe("gbm-sc");
    ["scview", "figmode", "figpanel", "figpatient"].forEach((k) => expect(p.get(k)).toBeNull());
  });

  it("de-duplicates and drops empty ids", () => {
    const p = params(cellsUrl("MGH303", ["c1", "c1", null, "c2", ""], "n", OPTS));
    expect(decodeGroups(p.get("scgroups")).MGH303[0].cells).toEqual(["c1", "c2"]);
  });

  it("gives a plain patient link when no cells are passed", () => {
    const p = params(cellsUrl("MGH303", [], "", OPTS));
    expect(p.get("report")).toBe("MGH303");
    expect(p.get("scgroups")).toBeNull();
    expect(p.get("scsel")).toBeNull();
  });

  it("sets a locus only when it is complete", () => {
    expect(params(cellsUrl("M", ["c"], "n", { ...OPTS, locus: { chr: "12", from: 1, to: 2 } })).get("location")).toBe("12:1-12:2");
    expect(params(cellsUrl("M", ["c"], "n", { ...OPTS, locus: { chr: "12" } })).get("location")).toBeNull();
  });

  it("returns null without a patient", () => {
    expect(cellsUrl(null, ["c1"], "n", OPTS)).toBeNull();
  });
});

describe("selectionUrl", () => {
  const sel = { patient: "MGH303", cells: new Set(["c1", "c2", "c3"]), label: "CI2 carriers" };

  it("names the group from the selection label and its size", () => {
    const p = params(selectionUrl(sel, OPTS));
    expect(p.get("scsel")).toBe("CI2 carriers (3 cells)");
    expect(decodeGroups(p.get("scgroups")).MGH303[0].cells.sort()).toEqual(["c1", "c2", "c3"]);
  });

  it("is null for an empty or missing selection, so the button can hide", () => {
    expect(selectionUrl(null, OPTS)).toBeNull();
    expect(selectionUrl({ patient: "M", cells: new Set() }, OPTS)).toBeNull();
    expect(selectionUrl({ cells: new Set(["c1"]) }, OPTS)).toBeNull();
  });
});
