import { decodeGraph, decodeTable, isGraphBundle, mergeBundles } from "./graphBundle";

// encoded by gos/scripts/make_sc_matrix.py encode_graph()
const encoded = {
  settings: { raw: { y_axis: { title: "copy number" } } },
  intervals: {
    t: 1,
    n: 2,
    k: ["chromosome", "startPoint", "endPoint", "iid", "y", "type", "note"],
    c: [["1", "1"], [1, 1001], [1000, 5000], [1, 2], [2, 3], { v: "interval" }, [null, "x"]],
    a: { note: [0] },
  },
  connections: { t: 1, n: 1, k: ["cid", "source", "sink", "type"], c: [[1], [1], [-2], ["REF"]] },
};

describe("graph bundles (brief 66)", () => {
  it("decodes columnar tables losslessly: constants, absent keys, explicit nulls", () => {
    const rows = decodeTable({ t: 1, n: 2, k: ["a", "b"], c: [[null, 1], { v: "k" }], a: {} });
    expect(rows).toEqual([{ a: null, b: "k" }, { a: 1, b: "k" }]);
    const g = decodeGraph(encoded);
    expect(g.settings).toEqual({ y_axis: { title: "copy number" } });
    expect(g.intervals).toEqual([
      { chromosome: "1", startPoint: 1, endPoint: 1000, iid: 1, y: 2, type: "interval" },
      { chromosome: "1", startPoint: 1001, endPoint: 5000, iid: 2, y: 3, type: "interval", note: "x" },
    ]);
    expect(g.connections).toEqual([{ cid: 1, source: 1, sink: -2, type: "REF" }]);
  });

  it("merges parts; covers units with and without a graph", () => {
    const b1 = { format: "gos-sc-graph-bundle", version: 1, units: { "T0/c1": { g: encoded } }, no_graph: ["T0/c2"], mutations: [] };
    const b2 = { format: "gos-sc-graph-bundle", version: 1, units: { "M1/c3": { g: encoded } }, no_graph: [], mutations: ["M1/c3"] };
    const m = mergeBundles([{ format: "gos-sc-graph-bundle", version: 1, parts: ["a", "b"] }, b1, b2, { format: "other" }]);
    expect(m.covers("T0/c1")).toBe(true);
    expect(m.covers("T0/c2")).toBe(true);
    expect(m.covers("T0/c9")).toBe(false);
    expect(m.mutations.has("M1/c3")).toBe(true);
    expect(isGraphBundle({ format: "gos-sc-graph-bundle", version: 2 })).toBe(false);
  });
});
