import { deletionsNotDrawn } from "./homdelNote";

const ev = (over = {}) => ({ gene: "G1", vartype: "HOMDEL", homdel_by: "read depth", seqnames: "9", start: "100", end: "200", cell_ids: "c1,c2", ...over });
const graph = (y) => ({ intervals: [{ chromosome: "9", startPoint: 1, endPoint: 1000, y }] });

describe("deletionsNotDrawn", () => {
  it("names a deletion by read depth where the graph has copies", () => {
    expect(deletionsNotDrawn([ev()], "c1", graph(1))).toEqual(["G1"]);
  });
  it("is silent when the graph agrees, has no value there, or is not loaded", () => {
    expect(deletionsNotDrawn([ev()], "c1", graph(0))).toEqual([]);
    expect(deletionsNotDrawn([ev()], "c1", graph(null))).toEqual([]);
    expect(deletionsNotDrawn([ev()], "c1", null)).toEqual([]);
  });
  it("is silent for other cells, other kinds of event and calls not made by read depth", () => {
    expect(deletionsNotDrawn([ev()], "c10", graph(1))).toEqual([]);
    expect(deletionsNotDrawn([ev({ vartype: "AMP" }), ev({ homdel_by: undefined })], "c1", graph(1))).toEqual([]);
  });
  it("counts a gene that is deleted in part as drawn", () => {
    const g = { intervals: [{ chromosome: "9", startPoint: 1, endPoint: 150, y: 1 }, { chromosome: "9", startPoint: 151, endPoint: 1000, y: 0 }] };
    expect(deletionsNotDrawn([ev()], "c1", g)).toEqual([]);
  });
});
