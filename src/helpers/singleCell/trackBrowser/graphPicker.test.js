import { orderUnitsByType, pickedUnitIds, pickerConfig, pickerTree, readPick, typeOfCell, validPick, writePick } from "./graphPicker";

const cells = [
  { cell_id: "c1", graph_type: "Single cell", clone_id: "cells A" },
  { cell_id: "c2", graph_type: "Single cell", clone_id: "cells B" },
  { cell_id: "c3", graph_type: "Single cell", clone_id: "cells A" },
  { cell_id: "pb1", graph_type: "Pseudobulk", clone_id: "Pseudobulk" },
  { cell_id: "bulk", graph_type: "Bulk WGS", clone_id: "Bulk WGS", label: "Bulk T" },
  { cell_id: "x", clone_id: null },
];
const units = cells.map((c) => ({ id: c.cell_id, label: c.label || c.cell_id, group: c.clone_id }));
const metadata = {
  graph_picker: {
    types: ["Bulk WGS", "Clone WGS", "Pseudobulk", "Single cell"],
    default: ["t:Bulk WGS", "g:cells A"],
    mode: "cells",
    loci: [{ label: "CDKN2A", locus: "chr9:21,000,000-23,500,000" }, { label: "no locus" }],
  },
};
const config = pickerConfig(metadata);
const typeById = new Map(cells.map((c) => [c.cell_id, typeOfCell(c, config)]));

describe("graph picker", () => {
  test("config: none without graph_picker; defaults and cleaning", () => {
    expect(pickerConfig({})).toBeNull();
    expect(pickerConfig(null)).toBeNull();
    expect(config.typeField).toBe("graph_type");
    expect(config.mode).toBe("cells");
    expect(config.coverage).toBe(true);
    expect(pickerConfig({ graph_picker: { coverage: false } }).coverage).toBe(false);
    expect(config.defaultPick).toEqual(["t:Bulk WGS", "g:cells A"]);
    expect(config.loci).toEqual([{ label: "CDKN2A", locus: "chr9:21,000,000-23,500,000" }]);
    expect(pickerConfig({ graph_picker: { type_field: "kind", mode: "bogus" } })).toMatchObject({ typeField: "kind", mode: null, types: [] });
  });
  test("units ordered by declared type, undeclared types last, input order kept within a type", () => {
    expect(orderUnitsByType(units, typeById, config).map((u) => u.id)).toEqual(["bulk", "pb1", "c1", "c2", "c3", "x"]);
    expect(typeById.get("x")).toBe("other");
  });
  test("tree: type -> group -> graph; single-group types list graphs directly", () => {
    const tree = pickerTree(units, typeById, config);
    expect(tree.map((t) => t.value)).toEqual(["t:Bulk WGS", "t:Pseudobulk", "t:Single cell", "t:other"]);
    expect(tree[0].title).toBe("Bulk WGS (1)");
    expect(tree[0].children).toEqual([{ title: "Bulk T", value: "u:bulk", key: "u:bulk" }]);
    const sc = tree[2];
    expect(sc.title).toBe("Single cell (3)");
    expect(sc.children.map((g) => g.value)).toEqual(["g:cells A", "g:cells B"]);
    expect(sc.children[0].children.map((u) => u.value)).toEqual(["u:c1", "u:c3"]);
    expect(sc.children[0].title).toBe("cells A (2)");
  });
  test("pick keeps graphs of whole types, groups and single ids; null keeps all, empty none", () => {
    expect(pickedUnitIds(units, typeById, ["t:Bulk WGS", "g:cells A"])).toEqual(["c1", "c3", "bulk"]);
    expect(pickedUnitIds(units, typeById, ["u:c2", "pb1"])).toEqual(["c2", "pb1"]);
    expect(pickedUnitIds(units, typeById, null)).toHaveLength(units.length);
    expect(pickedUnitIds(units, typeById, [])).toEqual([]);
    expect(pickedUnitIds(units, typeById, ["t:nope", "g:nope", "u:nope"])).toEqual([]);
  });
  test("URL round trip and stale keys dropped", () => {
    const keys = ["t:Bulk WGS", "g:cells A", "u:c2"];
    const search = `?dataset=d&graphs=${encodeURIComponent(writePick(keys))}`;
    expect(readPick(search)).toEqual(keys);
    expect(readPick("?dataset=d")).toBeNull();
    expect(readPick("?graphs=")).toEqual([]);
    // group names with commas (e.g. "Cells SC28, old (ratio)") survive the link (brief 37)
    const commas = ["g:Cells SC28, old (ratio)", "u:a%b", "t:Pseudobulk"];
    const u = new URL("http://x/");
    u.searchParams.set("graphs", writePick(commas));
    expect(readPick(u.search)).toEqual(commas);
    expect(writePick(commas)).toBe("g:Cells SC28%2C old (ratio),u:a%25b,t:Pseudobulk");
    expect(readPick("?graphs=t:Bulk,g:Cells SC28,old (ratio),u:c1")).toEqual(["t:Bulk", "g:Cells SC28, old (ratio)", "u:c1"]);
    expect(validPick(units, typeById, ["t:Bulk WGS", "t:gone", "g:cells B", "g:gone", "u:c1", "u:gone", "pb1"])).toEqual(["t:Bulk WGS", "g:cells B", "u:c1", "pb1"]);
  });
});
