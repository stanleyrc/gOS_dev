import fs from "fs";
import path from "path";
import { bufferReader, openBigWig } from "./bigwig";
import { atacBars, robustMax, slotRegion } from "./atacRows";

const slot = { window: { chrom: "1", start: 1, end: 10000 }, x0: 0, width: 100 }; // 100 bp per pixel

describe("ATAC rows on the track browser slots", () => {
  test("slot -> 0-based region and bp per pixel", () => {
    expect(slotRegion(slot)).toEqual({ chrom: "1", start: 0, end: 10000, bpPerPixel: 100 });
  });
  test("bars at pixel positions; sub-pixel records keep the column maximum", () => {
    const bars = atacBars([{ start: 0, end: 1000, value: 2 }, { start: 5000, end: 5010, value: 1 }, { start: 5020, end: 5030, value: 4 }, { start: 20000, end: 21000, value: 9 }], slot);
    expect(bars[0].px).toBe(0);
    expect(bars[0].w).toBeCloseTo(10, 1);
    expect(bars[0].v).toBe(2);
    expect(bars).toHaveLength(2);
    expect(bars[1]).toEqual({ px: 50, w: 1, v: 4 });
    expect(robustMax(bars, 1)).toBe(4);
    expect(robustMax([])).toBe(1);
  });
  test("reads the synthetic bigWig fixture through the slot region", async () => {
    const bw = await openBigWig(bufferReader(fs.readFileSync(path.join(__dirname, "__fixtures__", "tiny.bw"))));
    const r = slotRegion(slot);
    const res = await bw.readRegion(r.chrom, r.start, r.end, { bpPerPixel: 0 });
    const bars = atacBars(res.values, slot);
    expect(bars).toHaveLength(10); // 1 kb bins 0..9, value = bin index
    expect(bars[3].v).toBe(3);
    expect(bars[3].px).toBeCloseTo(30, 0);
  });
});
