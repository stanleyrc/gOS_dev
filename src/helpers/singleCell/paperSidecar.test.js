import { cellListMarks, entityOf, visibleFields, clickHint, selectionTable, panelTables, tableTsv, sidecarExtras, axisReadout, markPositions, plotHitAt, toData, toPage, axisPosition, highlightRects, hitAt, parseSidecar, rowBand, rowIndexAt, rowsBetween } from "./paperSidecar";

const side = parseSidecar({
  format: "gos-paper-sidecar/1",
  page: { w: 500, h: 400 },
  regions: [
    { id: "t", panel: "B", x: 0, y: 100, w: 50, h: 40, rows: ["c1", "c2", "c3", "c4"], rowset: "B", label: "Tree tip" },
    { id: "k", panel: "B", x: 60, y: 100, w: 10, h: 40, rows: ["c1", "c2", "c3", "c4"], rowset: "B", values: ["Clone1", "Clone1", "Clone2", null], value_label: "clade" },
    { id: "cn", panel: "B", x: 100, y: 100, w: 100, h: 40, rows: ["c1", "c2", "c3", "c4"], rowset: "B", axis: { type: "genome", chr: "7", from: 50e6, to: 60e6 } },
    { id: "bad", x: 0, y: 0, w: 0, h: 10, rows: ["x"] },
  ],
});

describe("interactive-paper sidecar", () => {
  it("parses regions and drops degenerate ones", () => {
    expect(side.page).toEqual({ w: 500, h: 400 });
    expect(side.regions.map((r) => r.id)).toEqual(["t", "k", "cn"]);
    expect(parseSidecar({})).toBeNull();
  });
  it("maps page points to rows, values and genome positions", () => {
    const r = side.regions[0];
    expect(rowIndexAt(r, 100)).toBe(0);
    expect(rowIndexAt(r, 139.9)).toBe(3);
    expect(rowIndexAt(r, 99)).toBe(-1);
    expect(rowBand(r, 1)).toEqual({ y0: 110, y1: 120 });
    const h = hitAt(side, 150, 125);
    expect(h.id).toBe("c3");
    expect(h.extras).toEqual([{ label: "clade", value: "Clone2" }]);
    expect(h.position).toEqual({ chr: "7", pos: 55e6 });
    expect(hitAt(side, 300, 125)).toBeNull();
    expect(axisPosition(side.regions[0], 10)).toBeNull();
  });
  it("brushes rows and highlights them across the rowset", () => {
    expect(rowsBetween(side.regions[0], 125, 105)).toEqual(["c1", "c2", "c3"]);
    const rects = highlightRects(side, "B", "t", new Set(["c1", "c2", "c4"]));
    expect(rects.length).toBe(6);
    expect(rects[0]).toEqual({ x: 0, y: 100, w: 50, h: 20 });
    expect(rects[1]).toEqual({ x: 0, y: 130, w: 50, h: 10 });
    expect(highlightRects(side, "B", "t", new Set())).toEqual([]);
  });
});

describe("ggplot plot regions", () => {
  const sc = parseSidecar({
    regions: [
      {
        id: "p#1",
        kind: "plot",
        x: 100,
        y: 0,
        w: 100,
        h: 100,
        xscale: { discrete: true, range: [0.5, 2.5], labels: ["MES", "AC"] },
        yscale: { discrete: false, range: [0, 10] },
        marks: [
          { type: "points", x: [1, 2], y: [5, 8], fields: { cell: ["c1", "c2"], patient: "P1" } },
          { type: "rects", xmin: [0.6], xmax: [1.4], ymin: [0], ymax: [2], fields: { patient: ["P2"] } },
        ],
      },
    ],
  });
  const r = sc.regions[0];
  it("converts between data and page", () => {
    expect(toPage(r, 1, 5)).toEqual([125, 50]);
    expect(toData(r, 125, 50)).toEqual([1, 5]);
    expect(axisReadout(r, 175, 0)).toEqual({ x: "AC", y: 10 });
  });
  it("hits the nearest point, then rects, then axes", () => {
    const h = plotHitAt(sc, 126, 51);
    expect(h.fields).toEqual({ cell: "c1", patient: "P1" });
    expect(plotHitAt(sc, 125, 90).fields).toEqual({ patient: "P2" });
    expect(plotHitAt(sc, 190, 90).axis.x).toBe("AC");
    expect(plotHitAt(sc, 10, 10)).toBeNull();
  });
  it("finds linked marks by field", () => {
    const m = markPositions(sc, "cell", new Set(["c2"]));
    expect(m).toHaveLength(1);
    expect(m[0][0]).toBeCloseTo(175);
    expect(m[0][1]).toBeCloseTo(20);
  });
});

describe("sidecar figure extras", () => {
  it("reads walk display names and the figure's ecDNA SNV set for a patient", () => {
    const sc = parseSidecar({ regions: [], data: { walk_names: { patient: "P1", names: { w1: "Long 1" }, colors: { w1: "#000000" } }, ecdna_snvs: { patient: "P1", chromosome: "7", sites: ["100_A_T", "200_G_C"], pos: [100, 200], class: ["a", "b"], cell: ["c1", "c2"], site: ["100_A_T", "200_G_C"], frac: [0.5, 1] } } });
    const x = sidecarExtras(sc, "P1");
    expect(x.walkNames).toEqual({ w1: "Long 1" });
    expect(x.ecdnaSnvs.map((v) => v.id)).toEqual(["7_100_A_T", "7_200_G_C"]);
    expect(x.ecdnaSnvs[1].frac.get("c2")).toBe(1);
    expect(sidecarExtras(sc, "P2").walkNames).toBeNull();
  });
});

describe("panel data tables", () => {
  it("builds tables from plot data frames and row areas", () => {
    const sc = parseSidecar({
      regions: [
        { id: "b#1", panel: "b", kind: "plot", x: 0, y: 0, w: 10, h: 10, xscale: { range: [0, 1] }, yscale: { range: [0, 1] }, label: "burden", table: { columns: ["patient", "n"], data: { patient: ["P1", "P2"], n: [3, 4] } } },
        { id: "B-k", panel: "B", x: 0, y: 0, w: 5, h: 10, rows: ["c1", "c2"], rowset: "B", values: ["Clone1", "Clone2"], value_label: "clade", patient: "P9" },
        { id: "B-t", panel: "B", x: 5, y: 0, w: 5, h: 10, rows: ["c1", "c2"], rowset: "B" },
      ],
    });
    const t = panelTables(sc, "b");
    expect(t.map((x) => x.columns)).toEqual([["patient", "n"], ["row", "cell", "clade"]]);
    expect(t[0].rows).toEqual([["P1", 3], ["P2", 4]]);
    expect(t[1].rows[1]).toEqual([2, "c2", "Clone2"]);
    expect(tableTsv(t[0])).toBe("patient\tn\nP1\t3\nP2\t4");
  });
});

describe("selection table", () => {
  it("collects what the figure shows about selected cells", () => {
    const sc = parseSidecar({
      regions: [
        { id: "k", panel: "B", x: 0, y: 0, w: 5, h: 10, rows: ["c1", "c2"], rowset: "B", values: ["Clone1", "Clone2"], value_label: "clade (fig)" },
        { id: "p#1", panel: "g", kind: "plot", x: 0, y: 0, w: 10, h: 10, xscale: { range: [0, 1] }, yscale: { range: [0, 1] }, marks: [{ type: "points", x: [0.1, 0.2], y: [0.1, 0.2], fields: { cell: ["c2", "c9"], state: ["AC", "MES"] } }] },
      ],
    });
    const t = selectionTable(sc, ["c2", "c1"], (id) => ({ c1: { clone_id: "Clone1", state: "NPC" } })[id] || null);
    expect(t.columns).toEqual(["cell", "clade", "state", "clade (fig)", "g:state"]);
    expect(t.rows).toEqual([["c2", null, null, "Clone2", "AC"], ["c1", "Clone1", "NPC", "Clone1", null]]);
  });
});

describe("mark links", () => {
  const { paperLinkUrl, visibleFields } = require("./paperSidecar");
  it("keeps the dataset and the link's own parameters only", () => {
    const u = paperLinkUrl("report=BWH70&tab=14&walk=EGFR+1", "?dataset=gbm-sc&scview=paperfig4&figpanel=c&report=X", "/sclarke/gOS_dev/");
    expect(u).toBe("/sclarke/gOS_dev/?dataset=gbm-sc&report=BWH70&tab=14&walk=EGFR+1");
    const q = new URLSearchParams(u.split("?")[1]);
    expect(q.get("walk")).toBe("EGFR 1");
    expect(q.get("scview")).toBeNull();
  });
  it("rejects empty links and links without a report", () => {
    expect(paperLinkUrl("", "?dataset=x")).toBeNull();
    expect(paperLinkUrl(null)).toBeNull();
    expect(paperLinkUrl("tab=7", "?dataset=x")).toBeNull();
  });
  it("hides link plumbing from tooltips", () => {
    expect(visibleFields({ cell: "c1", link: "report=A", link_label: "x", origin: "excision" }).map(([k]) => k)).toEqual(["origin"]);
  });
});

describe("click follows the tooltip", () => {
  const { clickTarget } = require("./paperSidecar");
  const hov = { fields: { cell: "A" } };
  it("uses the hovered mark for a click at the hover point (rounded pixels)", () => {
    expect(clickTarget(hov, { px: 100.4, py: 50.6 }, 100, 51)).toBe(hov);
  });
  it("re-hit-tests when the click is elsewhere or nothing is hovered", () => {
    expect(clickTarget(hov, { px: 100, py: 50 }, 110, 50)).toBeNull();
    expect(clickTarget(null, { px: 100, py: 50 }, 100, 50)).toBeNull();
    expect(clickTarget({ axis: {} }, { px: 100, py: 50 }, 100, 50)).toBeNull();
  });
});

describe("mark entities (cells / genes lists)", () => {
  it("parses arrays and ;-separated strings", () => {
    expect(entityOf({ cells: ["P1_c1", "P1_c2"], genes: "EGFR; MYC" })).toEqual({ cells: ["P1_c1", "P1_c2"], genes: ["EGFR", "MYC"] });
    expect(entityOf(null)).toEqual({ cells: [], genes: [] });
  });
  it("summarizes lists in the tooltip and names the click action", () => {
    const f = { label: "bin 1", cells: ["a", "b", "c"], genes: ["G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9"] };
    const v = Object.fromEntries(visibleFields(f));
    expect(v.cells).toBe("3");
    expect(v.genes).toBe("G1, G2, G3, G4, G5, G6, G7, G8 … (9)");
    expect(clickHint({ cells: ["a", "b"] })).toBe("click to select these 2 cells · shift adds");
    expect(clickHint({ genes: ["A"] })).toMatch(/gene card \(1 genes\)/);
    expect(clickHint({ cell: "x" })).toMatch(/click to select/);
    expect(clickHint({ cells: ["a"], gene: "EGFR" })).toMatch(/select these 1 cells.*alt-click for the gene card/);
  });
  it("normalizes rect hits on reversed (page y-down) scales", () => {
    const sc = parseSidecar({ format: "gos-paper-sidecar/1", page: { w: 100, h: 100 }, regions: [{ id: "c-t", kind: "plot", x: 10, y: 10, w: 50, h: 50,
      xscale: { range: [10, 60] }, yscale: { range: [60, 10] }, marks: [{ type: "rects", xmin: [20], xmax: [30], ymin: [40], ymax: [20], fields: { label: ["t"] } }] }] });
    const h = plotHitAt(sc, 25, 30);
    expect(h.fields.label).toBe("t");
    expect(h.rect).toEqual({ x: 20, y: 20, w: 10, h: 20 });
  });
});

describe("cellListMarks", () => {
  const sc = {
    regions: [
      { kind: "plot", x: 0, y: 0, w: 100, h: 100, xscale: { lo: 0, hi: 10 }, yscale: { lo: 0, hi: 10 },
        marks: [
          { type: "points", x: [1, 5], y: [1, 5], fields: { cells: [["a", "b"], ["c"]] } },
          { type: "rects", xmin: [0], xmax: [2], ymin: [0], ymax: [5], fields: { cells: [["c", "d"]] } },
        ] },
    ],
  };
  it("rings bins holding a selected cell and boxes rect groups", () => {
    const m = cellListMarks(sc, new Set(["c"]));
    expect(m.rings).toEqual([[50, 50]]);
    expect(m.rects).toEqual([{ x: 0, y: 50, w: 20, h: 50 }]);
    expect(cellListMarks(sc, new Set(["zz"])).rings).toEqual([]);
    expect(cellListMarks(null, new Set(["c"]))).toEqual({ rings: [], rects: [] });
  });
});
