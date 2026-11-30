import {
  CF_FIELDS, CLADE_PALETTE, cfKeyOfField, lighten, lowSupportIds, NA_TREE, cfSettings, isMutedLabel, subtreeGroups, cfStripFields, flatGroups, groupMembers, groupOptionLabel, hasFlatLabels, shortGroup, stripLegend, cladeAtNode, cladeFieldColors, cladeOverlay, drawnMembers, icicleModel, isCladesFinal, levelOptions,
  lineageText, stemBin, stemColor, visibleClades, withCladeFinalFields, withPaperTree,
} from "./cladesFinal";

// synthetic: 6 tumor cells a..f and one normal n; ((((a,b)K1.1,c)K1,(d,e)K2),f),n)
const doc = {
  patient: "P1",
  tree: { name: "paper_x", file: "trees/paper_x.nwk", label: "Paper tree", drawable: true },
  clades: [
    { id: "P1_K1", level: 1, parent: null, cells: 3, stem_snvs: 60, tbe: 1, terminal: false, members: ["a", "b", "c"] },
    { id: "P1_K1.1", level: 2, parent: "P1_K1", cells: 2, stem_snvs: 7, tbe: 0.95, terminal: true, members: ["a", "b"] },
    { id: "P1_K2", level: 1, parent: null, cells: 2, stem_snvs: 30, tbe: 0.99, terminal: true, members: ["d", "e"] },
  ],
  partition: [],
  lineages: [{ name: "P1 X lineage", monophyletic: false, members: ["c", "d"] }],
  cells: {
    a: { partition: "P1_K1.1", deepest: "P1_K1.1", path: ["P1_K1", "P1_K1.1"], lineage: null },
    b: { partition: "P1_K1.1", deepest: "P1_K1.1", path: ["P1_K1", "P1_K1.1"], lineage: null },
    c: { partition: "P1_K1_rest", deepest: "P1_K1", path: ["P1_K1"], lineage: "P1 X lineage" },
    d: { partition: "P1_K2", deepest: "P1_K2", path: ["P1_K2"], lineage: "P1 X lineage" },
    e: { partition: "P1_K2", deepest: "P1_K2", path: ["P1_K2"], lineage: null },
    f: { partition: "unassigned", deepest: null, path: [], lineage: null },
  },
};
const order = ["a", "b", "c", "d", "e", "f", "n"];
// layout nodes as layoutTree builds them (leaves first/last row; internal x = depth)
const leaf = (i, x, parent) => ({ isLeaf: true, firstLeaf: i, lastLeaf: i, x, y: i, parent, name: order[i] });
const layout = {
  nodes: [
    { isLeaf: false, firstLeaf: 0, lastLeaf: 6, x: 0, parent: -1, children: [1, 12] }, // 0 root
    { isLeaf: false, firstLeaf: 0, lastLeaf: 5, x: 1, parent: 0, children: [2, 11] }, // 1 tumor
    { isLeaf: false, firstLeaf: 0, lastLeaf: 4, x: 2, parent: 1, children: [3, 8] }, // 2
    { isLeaf: false, firstLeaf: 0, lastLeaf: 2, x: 3, parent: 2, children: [4, 7] }, // 3 K1
    { isLeaf: false, firstLeaf: 0, lastLeaf: 1, x: 4, parent: 3, children: [5, 6] }, // 4 K1.1
    leaf(0, 5, 4), leaf(1, 5, 4), leaf(2, 5, 3), // 5 a, 6 b, 7 c
    { isLeaf: false, firstLeaf: 3, lastLeaf: 4, x: 3, parent: 2, children: [9, 10] }, // 8 K2
    leaf(3, 5, 8), leaf(4, 5, 8), leaf(5, 5, 1), leaf(6, 5, 0), // 9 d, 10 e, 11 f, 12 n
  ],
};

describe("cladesFinal", () => {
  it("validates the document", () => {
    expect(isCladesFinal(doc)).toBe(true);
    expect(isCladesFinal({ clades: [] })).toBe(false);
    expect(isCladesFinal(null)).toBe(false);
  });

  it("bins stem lengths", () => {
    expect(stemBin(4)).toBe(-1);
    expect(stemBin(5)).toBe(0);
    expect(stemBin(24)).toBe(1);
    expect(stemBin(60)).toBe(3);
    expect(stemBin(900)).toBe(5);
    expect(stemColor(3)).toBeNull();
  });

  it("adds the paper tree as the default drawable tree", () => {
    const idx = withPaperTree([{ name: "gos", label: "Pipeline" }, { name: "other", drawable: true, default: true }], doc);
    expect(idx.map((t) => t.name)).toEqual(["gos", "other", "paper_x"]);
    expect(idx.find((t) => t.name === "other").default).toBe(false);
    expect(idx.find((t) => t.name === "paper_x").default).toBe(true);
    expect(withPaperTree(null, doc).map((t) => t.name)).toEqual(["gos", "paper_x"]);
    const idx2 = [{ name: "gos" }];
    expect(withPaperTree(idx2, null)).toBe(idx2);
  });

  it("adds per-cell fields only for cells in the file", () => {
    const cells = withCladeFinalFields(order.map((cell_id) => ({ cell_id })), doc);
    expect(cells[0][CF_FIELDS.partition]).toBe("P1_K1.1");
    expect(cells[2][CF_FIELDS.lineage]).toBe("X lineage");
    expect(cells[5][CF_FIELDS.deepest]).toBe("tumor root (no clade)");
    expect(cells[6][CF_FIELDS.partition]).toBeUndefined();
    expect(lineageText("P1 A; P1 B", "P1")).toBe("A + B");
  });

  it("colors groups in row order, rest and unassigned muted", () => {
    const cells = withCladeFinalFields(order.map((cell_id) => ({ cell_id })), doc);
    const col = cladeFieldColors(cells, CF_FIELDS.partition, order);
    expect(col["P1_K1.1"]).not.toBe(col.P1_K2);
    expect(col.P1_K1_rest).toBe("#b8c4d6");
    expect(col.unassigned).toBe("#cfcfcf");
  });

  it("filters clades by level and stem", () => {
    expect(levelOptions(doc)).toEqual(["all", 1, 2, "terminal"]);
    expect(visibleClades(doc, { level: "all", minStem: 5 }).map((c) => c.id)).toEqual(["P1_K1", "P1_K1.1", "P1_K2"]);
    expect(visibleClades(doc, { level: 1, minStem: 5 }).map((c) => c.id)).toEqual(["P1_K1", "P1_K2"]);
    expect(visibleClades(doc, { level: "terminal", minStem: 10 }).map((c) => c.id)).toEqual(["P1_K2"]);
    expect(visibleClades(doc, { minStem: 50 }).map((c) => c.id)).toEqual(["P1_K1"]);
  });

  it("places clades on the drawn tree", () => {
    const tumor = new Set(Object.keys(doc.cells));
    const ov = cladeOverlay(layout, order, doc.clades, tumor);
    const k1 = ov.find((o) => o.id === "P1_K1");
    expect([k1.row0, k1.row1, k1.node, k1.contiguous]).toEqual([0, 2, 3, true]);
    expect(ov.find((o) => o.id === "P1_K2").node).toBe(8);
    // a node inside K1.1 resolves to K1.1, a node of K1 to K1
    expect(cladeAtNode(ov, layout.nodes[4]).id).toBe("P1_K1.1");
    expect(cladeAtNode(ov, layout.nodes[3]).id).toBe("P1_K1");
    expect(cladeAtNode(ov, layout.nodes[1])).toBeNull();
    // a and c with b (a tumor cell) between them: not a clade of the drawn tree
    const odd = cladeOverlay(layout, order, [{ id: "x", members: ["a", "c"] }], tumor)[0];
    expect(odd.contiguous).toBe(false);
  });

  it("builds the icicle grid", () => {
    const m = icicleModel(doc, order, { minStem: 5 });
    expect(m.levels).toBe(2);
    expect(m.cladeAt(0, 1).id).toBe("P1_K1");
    expect(m.cladeAt(0, 2).id).toBe("P1_K1.1");
    expect(m.cladeAt(2, 2)).toBeNull();
    expect(m.cladeAt(6, 1)).toBeNull();
    expect(icicleModel(doc, order, { minStem: 10 }).cladeAt(0, 2)).toBeNull();
    expect(m.lineageAt(3, 0)).toBe(true);
    expect(m.lineageAt(4, 0)).toBe(false);
    expect(drawnMembers(doc.clades[2], order)).toEqual(["d", "e"]);
  });

  // schema 2: one label per cell (clade = terminal paper clade or unassigned; lineage_main; flat clades A/B)
  const flat = {
    ...doc,
    cells: {
      a: { ...doc.cells.a, clade: "P1_K1.1", lineage_main: null, flat_clade_B: "P1_B01", flat_clade_A: "P1_A01" },
      b: { ...doc.cells.b, clade: "P1_K1.1", lineage_main: null, flat_clade_B: "P1_B01", flat_clade_A: "P1_A01" },
      c: { ...doc.cells.c, clade: "unassigned", lineage_main: "P1 X lineage", flat_clade_B: "unassigned", flat_clade_A: "P1_A01" },
      d: { ...doc.cells.d, clade: "P1_K2", lineage_main: "P1 X lineage", flat_clade_B: "P1_B02", flat_clade_A: "P1_A02" },
      e: { ...doc.cells.e, clade: "P1_K2", lineage_main: null, flat_clade_B: "P1_B02", flat_clade_A: "P1_A02" },
      f: { ...doc.cells.f, clade: NA_TREE, lineage_main: null, flat_clade_B: NA_TREE, flat_clade_A: NA_TREE },
    },
    flat_groups: { flat_clade_B: [{ id: "P1_B01", cells: 2, tbe: 0.97, stem_snvs: 12 }, { id: "P1_B02", cells: 2, tbe: 1, stem_snvs: 30 }, { id: "unassigned", cells: 1 }] },
  };

  it("defaults to the flat clade label, nested clades off", () => {
    expect(hasFlatLabels(flat)).toBe(true);
    expect(hasFlatLabels(doc)).toBe(false);
    const s = cfSettings({}, flat);
    expect([s.colorBy, s.treeColor, s.nested, s.overlay, s.icicle, s.lineages]).toEqual(["flat_clade_A", true, false, false, false, false]);
    expect(cfSettings({ cfTreeColor: false }, flat).treeColor).toBe(false);
    expect(cfSettings({ cfColorBy: "none" }, flat).treeColor).toBe(false);
    expect(cfSettings({}, doc).colorBy).toBe("partition");
    // the old overlay / icicle switches only apply once nested clades are on
    expect(cfSettings({ cfOverlay: true, cfIcicle: true }, flat).overlay).toBe(false);
    const on = cfSettings({ cfNested: true }, flat);
    expect([on.overlay, on.icicle, on.lineages]).toEqual([true, true, true]);
    expect(cfSettings({ cfColorBy: "bogus" }, flat).colorBy).toBe("flat_clade_A");
  });

  it("shows the color-by strip and one lineage strip", () => {
    expect(cfStripFields(flat, "clade")).toEqual([CF_FIELDS.clade, CF_FIELDS.lineage_main]);
    expect(cfStripFields(flat, "flat_clade_B")).toEqual([CF_FIELDS.flat_clade_B, CF_FIELDS.lineage_main]);
    expect(cfStripFields(flat, "lineage_main")).toEqual([CF_FIELDS.lineage_main]);
    expect(cfStripFields(flat, "none")).toEqual([CF_FIELDS.lineage_main]);
    expect(cfStripFields(doc, "partition")).toEqual([CF_FIELDS.partition]);
  });

  it("adds the flat per-cell fields", () => {
    const cells = withCladeFinalFields(order.map((cell_id) => ({ cell_id })), flat);
    expect(cells[0][CF_FIELDS.clade]).toBe("P1_K1.1");
    expect(cells[2][CF_FIELDS.clade]).toBe("unassigned");
    expect(cells[2][CF_FIELDS.lineage_main]).toBe("X lineage");
    expect(cells[0][CF_FIELDS.lineage_main]).toBeUndefined();
    expect(cells[3][CF_FIELDS.flat_clade_A]).toBe("P1_A02");
    expect(cells[6][CF_FIELDS.clade]).toBeUndefined();
    const col = cladeFieldColors(cells, CF_FIELDS.clade, order);
    expect(col.unassigned).toBe("#cfcfcf");
    expect(col[NA_TREE]).toBe("#f0f0f0");
    expect(col["P1_K1.1"]).not.toBe(col.P1_K2);
    const leg = stripLegend(col, cells, CF_FIELDS.clade, "P1");
    expect(leg.map((g) => g.label)).toEqual(["K1.1", "K2", "unassigned", NA_TREE]);
    expect(leg[0].cells).toBe(2);
  });

  it("lists groups and selects their cells", () => {
    expect(flatGroups(flat, "flat_clade_B").map((g) => g.id)).toEqual(["P1_B01", "P1_B02", "unassigned"]);
    // counted from the cells when flat_groups lacks the key
    expect(flatGroups(flat, "clade")[0]).toEqual({ id: "P1_K1.1", cells: 2, cells_in_report: 2 });
    expect(groupMembers(flat, "clade", "P1_K2", order)).toEqual(["d", "e"]);
    expect(groupMembers(flat, "lineage_main", "P1 X lineage", order)).toEqual(["c", "d"]);
    expect(groupMembers(flat, "clade", "P1_K9", order)).toEqual([]);
    expect(shortGroup("P1_B01", "P1")).toBe("B01");
    expect(groupOptionLabel(flat.flat_groups.flat_clade_B[0], "P1")).toBe("B01 · 2 cells · TBE 0.97 · 12 stem SNVs");
  });

  it("uses the paper palette in tree order and colors whole clade subtrees", () => {
    const cells = withCladeFinalFields(order.map((cell_id) => ({ cell_id })), flat);
    const col = cladeFieldColors(cells, CF_FIELDS.flat_clade_B, order);
    expect([col.P1_B01, col.P1_B02]).toEqual([CLADE_PALETTE[0], CLADE_PALETTE[1]]);
    // reversed tree order -> reversed colors (assigned top to bottom)
    const rev = cladeFieldColors(cells, CF_FIELDS.flat_clade_B, [...order].reverse());
    expect([rev.P1_B02, rev.P1_B01]).toEqual([CLADE_PALETTE[0], CLADE_PALETTE[1]]);
    // 13 groups cycle the 12-color palette
    const many = Array.from({ length: 13 }, (_, i) => ({ cell_id: `c${i}`, x: `g${i}` }));
    const m = cladeFieldColors(many.map((c) => ({ cell_id: c.cell_id, [CF_FIELDS.clade]: c.x })), CF_FIELDS.clade, many.map((c) => c.cell_id));
    expect(m.g12).toBe(CLADE_PALETTE[0]);
    expect(isMutedLabel("unassigned")).toBe(true);
    expect(isMutedLabel("P1_B01")).toBe(false);
    // per-node groups: B01 = a,b (node 4 and its leaves); B02 = d,e (node 8); c unassigned, f not on tree, n normal
    const labels = order.map((id) => cells.find((c) => c.cell_id === id)[CF_FIELDS.flat_clade_B]);
    const g = subtreeGroups(layout, labels);
    expect([g[4], g[5], g[6], g[8], g[9], g[10]]).toEqual(["P1_B01", "P1_B01", "P1_B01", "P1_B02", "P1_B02", "P1_B02"]);
    expect([g[0], g[1], g[2], g[3], g[7], g[11], g[12]]).toEqual([null, null, null, null, null, null, null]);
  });

  it("draws low-support (TBE < 0.9) flat clades in a lighter shade", () => {
    const d = { ...flat, flat_groups: { ...flat.flat_groups, flat_clade_A: [{ id: "P1_A01", cells: 3, tbe: 0.6, low_support: true }, { id: "P1_A02", cells: 2, tbe: 0.95, low_support: false }] } };
    expect([...lowSupportIds(d, "flat_clade_A")]).toEqual(["P1_A01"]);
    expect(lowSupportIds(d, "clade").size).toBe(0);
    expect(cfKeyOfField(CF_FIELDS.flat_clade_A)).toBe("flat_clade_A");
    expect(lighten("#000000", 0.5)).toBe("#808080");
    expect(lighten("#ffffff")).toBe("#ffffff");
    const cells = withCladeFinalFields(order.map((cell_id) => ({ cell_id })), d);
    const col = cladeFieldColors(cells, CF_FIELDS.flat_clade_A, order, lowSupportIds(d, "flat_clade_A"));
    expect(col.P1_A01).toBe(lighten(CLADE_PALETTE[0]));
    expect(col.P1_A02).toBe(CLADE_PALETTE[1]);
    expect(groupOptionLabel(d.flat_groups.flat_clade_A[0], "P1")).toBe("A01 · 3 cells · TBE 0.60 (low)");
  });
});
