import { FIT_RESERVE, fitHeatmapHeight } from "./heatmapFit";

describe("fitHeatmapHeight", () => {
  it("fits large tumors into the viewport", () => {
    expect(fitHeatmapHeight(461, "auto", 900)).toBe(900 - FIT_RESERVE);
    expect(fitHeatmapHeight(461, "auto", 1080)).toBe(1080 - FIT_RESERVE);
  });
  it("uses at most 4 px rows for small tumors", () => {
    expect(fitHeatmapHeight(110, "auto", 1080)).toBe(440);
    expect(fitHeatmapHeight(500, "auto", 600)).toBe(240);
    expect(fitHeatmapHeight(20, "auto", 1080)).toBe(160);
  });
  it("keeps fixed row heights", () => {
    expect(fitHeatmapHeight(100, 6, 900)).toBe(600);
    expect(fitHeatmapHeight(100, 1, 900)).toBe(160);
  });
});
