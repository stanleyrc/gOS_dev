import { atacEntryFor, cnAt, cnByChrom, domainsToRegions, packColor, parseGroupAtac, peaksToPoints, placeOf, signalToPoints } from "./groupAtac";

const chromoBins = {
  1: { chromosome: "1", startPoint: 1, endPoint: 1000, startPlace: 1, endPlace: 1000, color: "#ff0000" },
  2: { chromosome: "2", startPoint: 1, endPoint: 500, startPlace: 1001, endPlace: 1500, color: "#00ff00" },
};

test("index parsing and lookup by group or graph unit", () => {
  expect(parseGroupAtac({ format: "other" })).toBeNull();
  const ix = parseGroupAtac({ format: "gos-group-atac", groups: { g1: { bigwig: "a.bw" } }, units: { u1: "g1" } });
  expect(atacEntryFor(ix, { group: "g1" }).bigwig).toBe("a.bw");
  expect(atacEntryFor(ix, { unit: "u1" }).group).toBe("g1");
  expect(atacEntryFor(ix, { group: "nope", unit: "nope" })).toBeNull();
});

test("domains to 0-based chromosome regions across a boundary", () => {
  const { regions, bpPerPixel } = domainsToRegions([[901, 1100]], chromoBins, 100);
  expect(regions).toEqual([
    { chrom: "1", start: 900, end: 1000 },
    { chrom: "2", start: 0, end: 100 },
  ]);
  expect(bpPerPixel).toBeCloseTo(1.99);
  expect(placeOf(chromoBins, "chr2", 1)).toBe(1001);
  expect(packColor("#00ff00")).toBe(0x00ff00);
});

test("per-copy signal divides by graph CN and multiplies by ploidy; low CN is a gap", () => {
  const byChrom = cnByChrom([
    { chromosome: "1", startPoint: 1, endPoint: 500, y: 4 },
    { chromosome: "1", startPoint: 501, endPoint: 1000, y: 0 },
  ]);
  expect(cnAt(byChrom, "chr1", 250)).toBe(4);
  const parts = [{ chrom: "1", values: [{ start: 0, end: 10, value: 8 }, { start: 600, end: 610, value: 8 }] }];
  const raw = signalToPoints(parts, chromoBins);
  expect(raw.dataPointsY1).toEqual([8, 8]);
  const pc = signalToPoints(parts, chromoBins, { perCopy: { byChrom, ploidy: 2 } });
  expect(pc.dataPointsY1).toEqual([4]);
  expect(pc.dataPointsX).toEqual([6]);
});

test("peaks to summit points in view", () => {
  const by = new Map([["1", [{ start: 100, end: 200, signal: 5, summit: 10 }, { start: 950, end: 990, signal: 2, summit: null }]]]);
  const pts = peaksToPoints(by, [{ chrom: "1", start: 0, end: 500 }], chromoBins);
  expect(pts.dataPointsX).toEqual([111]);
  expect(pts.dataPointsY1).toEqual([5]);
});
