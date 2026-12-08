import { STACK_MAX, carrierStats, cnTicks, copiesTextColor, axisPos, capSelection, cladeRuns, coCarriage, concatRegions, copiesColor, copiesIndex, fmtMb, genesInRegions, genomicAt, idKey, isClosing, laneLayout, logFrac, nodesFromCoordinates, orderCells, panWindow, parseStackState, regionTicks, stackColors, stackWalk, walkFileOf, withStackState, zoomWindow } from "./walksStacked";

// synthetic walks only
const row = (key, tumor, extra = {}) => ({ key, tumor, display_name: key, ...extra });
const W = (key, tumor, nodes, extra = {}) => ({ key, row: row(key, tumor), nodes, junctions: [], ...extra });

describe("walksStacked URL state", () => {
  it("round-trips selection and options, keeping other parameters", () => {
    const s = { keys: ["PT1|R1|current|10", "PT2|R2|current|3"], color: "walk", order: "clade", sortBy: "PT1|R1|current|10", scale: "tumor", numbers: true };
    const q = withStackState("?scview=walks&wtumor=PT1", s);
    expect(q).toContain("scview=walks");
    expect(q).toContain("wtumor=PT1");
    expect(parseStackState(q)).toEqual(s);
  });
  it("drops defaults", () => {
    expect(withStackState("?a=1", { keys: [], color: "tumor", order: "tree", sortBy: "", scale: "all", numbers: false })).toBe("?a=1");
    expect(parseStackState("")).toEqual({ keys: [], color: "tumor", order: "tree", sortBy: "", scale: "all", numbers: false });
  });
  it("caps show-all-filtered", () => {
    const rows = Array.from({ length: STACK_MAX + 5 }, (_, i) => ({ key: `k${i}` }));
    const c = capSelection(rows);
    expect(c.keys).toHaveLength(STACK_MAX);
    expect(c.cut).toBe(5);
    expect(capSelection(rows.slice(0, 3)).cut).toBe(0);
  });
  it("maps walk sets to files", () => {
    expect(walkFileOf("current")).toBe("walks.json");
    expect(walkFileOf("peel_v4")).toBe("walks_peel_v4.json");
    expect(walkFileOf("figure")).toBeNull();
    expect(walkFileOf("../x")).toBeNull();
  });
});

describe("walksStacked geometry", () => {
  it("parses index coordinates", () => {
    expect(nodesFromCoordinates("chr7:100-200(+);chr7:300-400(-)")).toEqual([
      { chromosome: "7", start: 100, end: 200, strand: "+", cn: null },
      { chromosome: "7", start: 300, end: 400, strand: "-", cn: null },
    ]);
    expect(nodesFromCoordinates("2:5-9")[0].strand).toBe("+");
  });
  it("builds a lane walk from walks.json or falls back to coordinates", () => {
    const walk = { circular: true, nodes: [{ chromosome: "chr7", start: 1, end: 10, strand: "+", cn: 5 }, { chromosome: "7", start: 20, end: 30, strand: "-" }], junctions: [{ from: 0, to: 1, type: "ALT" }, { from: 1, to: 0, type: "ALT" }, { from: 3, to: 0, type: "ALT" }], cells: { c1: 2 } };
    const s = stackWalk(row("a", "PT1"), walk);
    expect(s.source).toBe("walks");
    expect(s.nodes[0].chromosome).toBe("7");
    expect(s.junctions).toHaveLength(2);
    expect(s.junctions.map((j) => j.closing)).toEqual([false, true]);
    const f = stackWalk(row("b", "PT1", { coordinates: "7:1-5", circular: false }), null);
    expect(f.source).toBe("coordinates");
    expect(f.cells).toBeNull();
  });
  it("marks the closing edge of a one-node circle", () => {
    expect(isClosing({ from: 0, to: 0, type: "ALT" }, 1, true)).toBe(true);
    expect(isClosing({ from: 0, to: 0, type: "ALT" }, 1, false)).toBe(false);
  });
  it("concatenates regions per chromosome in genome order, merging close intervals", () => {
    const walks = [W("a", "PT1", [{ chromosome: "12", start: 5e6, end: 6e6 }, { chromosome: "7", start: 50e6, end: 51e6 }]), W("b", "PT2", [{ chromosome: "7", start: 51.5e6, end: 52e6 }, { chromosome: "7", start: 80e6, end: 80.1e6 }, { chromosome: "X", start: 1e6, end: 2e6 }])];
    const { regions, total } = concatRegions(walks, { padFrac: 0, minPad: 0, mergeGap: 1e6, minFrac: 0, gapFrac: 0 });
    expect(regions.map((r) => `${r.chromosome}:${r.start}-${r.end}`)).toEqual(["7:50000000-52000000", "7:80000000-80100000", "12:5000000-6000000", "X:1000000-2000000"]);
    expect(total).toBe(2e6 + 0.1e6 + 1e6 + 1e6);
    expect(axisPos(regions, "chr7", 51e6)).toBe(1e6);
    expect(axisPos(regions, "7", 60e6)).toBeNull();
    expect(genomicAt(regions, 2.1e6 + 0.5e6)).toMatchObject({ chromosome: "12", pos: 5.5e6 });
  });
  it("keeps tiny regions visible and leaves gaps between them", () => {
    const walks = [W("a", "PT1", [{ chromosome: "1", start: 0, end: 100e6 }, { chromosome: "2", start: 10, end: 20 }])];
    const { regions, total, gap } = concatRegions(walks, { padFrac: 0, minPad: 0, minFrac: 0.05, gapFrac: 0.01 });
    expect(regions[1].width).toBeCloseTo(0.05 * (100e6 + 10));
    expect(gap).toBeGreaterThan(0);
    expect(total).toBeCloseTo(regions[1].offset + regions[1].width);
  });
  it("zooms and pans inside the axis", () => {
    expect(zoomWindow([0, 100], 0.5, 50, 100)).toEqual([25, 75]);
    expect(zoomWindow([0, 100], 0.5, 0, 100)).toEqual([0, 50]);
    expect(zoomWindow([25, 75], 4, 50, 100)).toEqual([0, 100]);
    expect(panWindow([25, 75], 40, 100)).toEqual([50, 100]);
    expect(panWindow([25, 75], -40, 100)).toEqual([0, 50]);
  });
  it("ticks at 1-2-5 steps", () => {
    expect(regionTicks(0, 10e6, 4)).toEqual([0, 5e6, 10e6]);
    expect(regionTicks(54.6e6, 56.1e6, 3)).toEqual([55e6, 55.5e6, 56e6]);
    expect(fmtMb("chr7", 54610416, 56092066)).toBe("7:54.61-56.09 Mb");
  });
  it("lists coding genes in the regions with drivers flagged", () => {
    const spans = [{ gene: "GENEA", chromosome: "7", start: 5, end: 9, coding: true }, { gene: "LNC", chromosome: "7", start: 5, end: 9, coding: false }, { gene: "FAR", chromosome: "7", start: 500, end: 900, coding: true }];
    expect(genesInRegions(spans, [{ chromosome: "7", start: 0, end: 100 }], { GENEA: {} })).toEqual([{ gene: "GENEA", chromosome: "7", start: 5, end: 9, coding: true, driver: true }]);
  });
});

describe("walksStacked lanes", () => {
  it("packs one lane per walk, grouped by tumor then position, with group gaps", () => {
    const walks = [W("b2", "PT2", [{ chromosome: "7", start: 5, end: 6 }]), W("a2", "PT1", [{ chromosome: "12", start: 1, end: 2 }]), W("a1", "PT1", [{ chromosome: "7", start: 9, end: 10 }])];
    const { lanes, height } = laneLayout(walks, { laneHeight: 30, groupGap: 10 });
    expect(lanes.map((l) => l.walk.key)).toEqual(["a1", "a2", "b2"]);
    expect(lanes.map((l) => l.y)).toEqual([0, 30, 70]);
    expect(height).toBe(100);
    expect(laneLayout(walks, { tumorOrder: ["PT2", "PT1"] }).lanes[0].walk.key).toBe("b2");
  });
  it("colors tumors by sorted name and walks by selection order", () => {
    const c = stackColors(["PT2", "PT1", "PT2"], ["k1", "k2"]);
    expect(Object.keys(c.tumor)).toEqual(["PT1", "PT2"]);
    expect(c.walk.k1).not.toBe(c.walk.k2);
  });
});

describe("walksStacked cells", () => {
  const cells = ["P_c1", "P_c2", "P_c3", "P_c4", "P_c5"];
  const tree = ["p-c3", "p-c1", "p-c4", "p-c2"]; // spelled differently on purpose
  const clade = { P_c1: "K1", P_c2: "K2", P_c3: "K2", P_c4: "unassigned", P_c5: "normal" };
  it("orders by tree (off-tree cells last)", () => {
    expect(orderCells(cells, { treeOrder: tree }).map((c) => c.id)).toEqual(["P_c3", "P_c1", "P_c4", "P_c2", "P_c5"]);
    expect(orderCells(cells, { treeOrder: tree })[0].clade).toBeNull();
  });
  it("orders by clade blocks in tree order, unassigned and normal last", () => {
    const o = orderCells(cells, { treeOrder: tree, cladeOf: (id) => clade[id], order: "clade" });
    expect(o.map((c) => c.id)).toEqual(["P_c3", "P_c2", "P_c1", "P_c4", "P_c5"]);
    expect(cladeRuns(o)).toEqual([{ clade: "K2", from: 0, to: 2 }, { clade: "K1", from: 2, to: 3 }, { clade: "unassigned", from: 3, to: 4 }, { clade: "normal", from: 4, to: 5 }]);
  });
  it("sorts by copies of one walk", () => {
    const cp = copiesIndex({ "P-c2": 9, P_c4: 3 });
    const by = (id) => cp.get(idKey(id)) || 0;
    expect(orderCells(cells, { treeOrder: tree, sortBy: by }).map((c) => c.id).slice(0, 2)).toEqual(["P_c2", "P_c4"]);
    expect(orderCells(cells, { treeOrder: tree, cladeOf: (id) => clade[id], order: "clade", sortBy: by }).map((c) => c.id)).toEqual(["P_c2", "P_c3", "P_c1", "P_c4", "P_c5"]);
  });
  it("counts co-carriage over cells measured for both walks", () => {
    const A = { key: "A", copies: copiesIndex({ c1: 2, c2: 1, c3: 4 }), measured: null };
    const B = { key: "B", copies: copiesIndex({ c2: 3, c4: 1 }), measured: new Set(["c1", "c2", "c3"].map(idKey)) };
    const [r] = coCarriage([A, B], ["c1", "c2", "c3", "c4"]);
    expect(r).toMatchObject({ a: "A", b: "B", n: 3, both: 1, onlyA: 2, onlyB: 0, either: 3 });
    expect(r.share).toBeCloseTo(1 / 3);
    expect(coCarriage([A, B], ["c1", "c2", "c3", "c4"], 3)[0]).toMatchObject({ both: 0, either: 2 });
  });
  it("colors copies on a log scale", () => {
    expect(copiesColor(0, 100)).toBeNull();
    expect(copiesColor(100, 100)).toBe("rgb(103,0,13)");
    expect(logFrac(10, 100)).toBeGreaterThan(0.5);
    expect(copiesColor(1, 100)).not.toBe(copiesColor(50, 100));
  });
});

describe("walksStacked copy-number scale", () => {
  it("ticks at real copy numbers up to max", () => {
    expect(cnTicks(443).map((t) => t.v)).toEqual([0, 1, 2, 5, 10, 20, 50, 100, 443]);
    expect(cnTicks(8).map((t) => t.v)).toEqual([0, 1, 2, 5, 8]);
    expect(cnTicks(0)).toEqual([{ v: 0, f: 0 }]);
    const t = cnTicks(443);
    expect(t[t.length - 1].f).toBe(1);
    t.slice(1).forEach((x, i) => expect(x.f).toBeGreaterThan(t[i].f));
  });
  it("summarizes carriers (median and max in carriers, measured cells only)", () => {
    const cp = copiesIndex({ c1: 2, c2: 10, c3: 4, c4: 100 });
    expect(carrierStats(cp, ["c1", "c2", "c3", "c4", "c5"])).toEqual({ measured: 5, carriers: 4, median: 7, max: 100 });
    expect(carrierStats(cp, ["c1", "c2", "c3", "c4", "c5"], new Set(["c1", "c2", "c3"].map(idKey)))).toEqual({ measured: 3, carriers: 3, median: 4, max: 10 });
    expect(carrierStats(cp, ["c5"])).toEqual({ measured: 1, carriers: 0, median: null, max: null });
  });
  it("picks readable text on the fill", () => {
    expect(copiesTextColor(100, 100)).toBe("#ffffff");
    expect(copiesTextColor(1, 100)).toBe("#1f1f1f");
  });
});
