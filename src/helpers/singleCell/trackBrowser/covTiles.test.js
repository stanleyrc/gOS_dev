import {
  UNIT_BLOCK, fetchPlan, pickCovResolution, planBytes, splitBlocks, unitBlocks, unitCoverage, unitRowIndex, validateCovIndex, windowBins,
} from "./covTiles";

// synthetic genome: chr1 1000 bp, chr2 600 bp; C = 4 bins per chunk; res 10 and 100
const chromoBins = {
  1: { chromosome: "1", startPoint: 1, endPoint: 1000, startPlace: 1 },
  2: { chromosome: "2", startPoint: 1, endPoint: 600, startPlace: 1001 },
};
const C = 4;
function makeIndex(U) {
  const r10 = { res: 10, file: "cov_10.u16", chroms: [{ name: "1", length: 1000, nbins: 100, chunk0: 0, nchunks: 25 }, { name: "2", length: 600, nbins: 60, chunk0: 25, nchunks: 15 }], nchunks: 40 };
  const r100 = { res: 100, file: "cov_100.u16", chroms: [{ name: "1", length: 1000, nbins: 10, chunk0: 0, nchunks: 3 }, { name: "2", length: 600, nbins: 6, chunk0: 3, nchunks: 2 }], nchunks: 5 };
  return { format: "gos-cov-tiles/1", scale: 100, na: 65535, chunk_bins: C, units: Array.from({ length: U }, (_, i) => ({ id: `u${i}`, kind: "cell" })), resolutions: [r100, r10] };
}
// file bytes for res entry: value(unit u, chrom c, bin i) = (u + 1) * 100 + i (CN = u + 1 + i / 100); NA at chr1 bin 7
function makeFile(idx, r) {
  const U = idx.units.length;
  const buf = new Uint16Array(r.nchunks * U * C).fill(65535);
  r.chroms.forEach((c) => {
    for (let i = 0; i < c.nbins; i += 1) {
      const g = c.chunk0 + Math.floor(i / C);
      for (let u = 0; u < U; u += 1) buf[g * U * C + u * C + (i % C)] = c.name === "1" && i === 7 ? 65535 : (u + 1) * 100 + i;
    }
  });
  return buf.buffer;
}

describe("gos-cov-tiles", () => {
  test("validates the index", () => {
    expect(validateCovIndex(makeIndex(2))).toEqual([]);
    expect(validateCovIndex({ format: "x" }).length).toBeGreaterThan(0);
    expect(unitRowIndex(makeIndex(3)).get("u2")).toBe(2);
  });
  test("picks the finest resolution that fits the width", () => {
    const idx = makeIndex(2);
    expect(pickCovResolution(idx, [{ chrom: "1", start: 1, end: 300 }], 100).res).toBe(10); // 30 bins
    expect(pickCovResolution(idx, [{ chrom: "1", start: 1, end: 1000 }], 50).res).toBe(100); // 100 bins > max(32, 50)
    expect(pickCovResolution(idx, [{ chrom: "1", start: 1, end: 1000 }], 2000).res).toBe(10);
  });
  test("window bins and chunks", () => {
    const idx = makeIndex(2);
    const [w] = windowBins(idx.resolutions[1], [{ chrom: "chr2", start: 15, end: 95 }], C);
    expect([w.lo, w.hi, w.n, w.g0, w.g1]).toEqual([1, 9, 9, 25, 27]);
    expect(windowBins(idx.resolutions[1], [{ chrom: "9", start: 1, end: 10 }], C)[0].missing).toBe(true);
  });
  test("plans one range per chunk for consecutive unit blocks and skips cached blocks", () => {
    const U = UNIT_BLOCK * 2 + 5;
    const idx = makeIndex(U);
    const r = idx.resolutions[1];
    const wb = windowBins(r, [{ chrom: "1", start: 1, end: 80 }], C); // bins 0..7 -> chunks 0, 1
    const blocks = unitBlocks([0, 70, 130]);
    expect(blocks).toEqual([0, 1, 2]);
    const plan = fetchPlan(idx, r, wb, blocks);
    expect(plan).toHaveLength(2);
    expect(plan[0].range).toEqual([0, U * C * 2 - 1]);
    expect(plan[1].range[0]).toBe(U * C * 2);
    expect(planBytes(plan)).toBe(2 * U * C * 2);
    const plan2 = fetchPlan(idx, r, wb, blocks, (g, b) => b === 1);
    expect(plan2).toHaveLength(4); // per chunk: block 0, then block 2
    expect(plan2[1].range[0]).toBe(2 * UNIT_BLOCK * C * 2);
  });
  test("decodes a unit's coverage in global coordinates, windows sorted and NA as NaN", () => {
    const idx = makeIndex(3);
    const r = idx.resolutions[1];
    const file = makeFile(idx, r);
    const windows = [{ chrom: "2", start: 1, end: 30 }, { chrom: "1", start: 51, end: 100 }];
    const wb = windowBins(r, windows, C);
    const cache = new Map();
    fetchPlan(idx, r, wb, unitBlocks([1])).forEach((p) => {
      splitBlocks(idx, p, file.slice(p.range[0], p.range[1] + 1)).forEach((blk) => cache.set(`${blk.g}|${blk.b}`, blk.values));
    });
    const cov = unitCoverage(idx, r, wb, 1, chromoBins, (g, b) => cache.get(`${g}|${b}`));
    expect(Array.from(cov.x)).toEqual([51, 61, 71, 81, 91, 1001, 1011, 1021]);
    expect(cov.y[0]).toBeCloseTo(2.05);
    expect(Number.isNaN(cov.y[2])).toBe(true); // chr1 bin 7
    expect(cov.y[5]).toBeCloseTo(2.0);
    expect(cov.binWidth).toBe(10);
    expect(cov.missingBins).toBe(0);
    const none = unitCoverage(idx, r, wb, 1, chromoBins, () => undefined);
    expect(none.missingBins).toBe(8);
  });
});
