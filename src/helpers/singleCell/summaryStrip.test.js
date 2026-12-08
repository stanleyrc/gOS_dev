import { previewTransform, subsetRows } from "./summaryStrip";

describe("previewTransform", () => {
  it("shifts by the domain offset in pixels and keeps scale 1 on a pure pan", () => {
    expect(previewTransform([[1000, 2000]], [[1100, 2100]], 500)).toBe("translateX(-50px) scaleX(1)");
  });
  it("scales on zoom", () => {
    expect(previewTransform([[0, 1000]], [[0, 500]], 100)).toBe("translateX(0px) scaleX(2)");
  });
  it("is null for several regions or changed region count", () => {
    expect(previewTransform([[0, 1], [2, 3]], [[0, 1], [2, 4]], 100)).toBeNull();
    expect(previewTransform([[0, 10]], [[0, 1], [2, 4]], 100)).toBeNull();
    expect(previewTransform(null, [[0, 1]], 100)).toBeNull();
  });
});

describe("subsetRows", () => {
  const colorAt = (r, c) => r * 100 + c;
  it("maps strip rows to heatmap rows for colors", () => {
    const s = subsetRows(new Int32Array([0, 1]), colorAt, [5, 9]);
    expect(s.colorAt(0, 1)).toBe(501);
    expect(s.colorAt(1, 0)).toBe(900);
  });
  it("keeps a shared column lookup and maps per-row lookups", () => {
    const shared = new Int32Array([0, 1, 2]);
    expect(subsetRows(shared, colorAt, [3]).cols).toBe(shared);
    const perRow = (r) => [r];
    expect(subsetRows(perRow, colorAt, [7, 8]).cols(1)).toEqual([8]);
  });
});
