import { cnAt, heatLayout, paintCovRow, rowAtY } from "./heatRows";

const chromoBins = {
  1: { chromosome: "1", startPoint: 1, endPoint: 1000, startPlace: 1 },
  2: { chromosome: "2", startPoint: 1, endPoint: 600, startPlace: 1001 },
};
const colorOf = (cn) => (Number.isFinite(cn) ? 100 + cn : 7);

describe("heat-map rows", () => {
  test("paints bins at the window's pixel columns and repeats the line over the row height", () => {
    const width = 20;
    const px = new Uint32Array(width * 3);
    // window chr1:1-100 drawn on 10 px starting at column 5 (left 5, x0 0): 10 bp per pixel
    const slots = [{ window: { chrom: "1", start: 1, end: 101 }, x0: 0, width: 10 }];
    const cov = { x: new Float64Array([1, 51]), y: new Float32Array([2, NaN]), binWidth: 50 };
    const n = paintCovRow(px, width, 1, 2, cov, slots, 5, chromoBins, colorOf);
    expect(n).toBe(10);
    expect(px[width + 5]).toBe(102);
    expect(px[width + 9]).toBe(102);
    expect(px[width + 10]).toBe(7); // NA bin -> missing colour
    expect(px[width + 15]).toBe(0); // outside the window: untouched
    expect(Array.from(px.subarray(2 * width, 3 * width))).toEqual(Array.from(px.subarray(width, 2 * width)));
    expect(px[5]).toBe(0); // line 0 untouched
  });
  test("clips bins to the window and skips other chromosomes", () => {
    const px = new Uint32Array(10);
    const slots = [{ window: { chrom: "2", start: 101, end: 201 }, x0: 0, width: 10 }];
    const cov = { x: new Float64Array([1001, 1051, 1101, 1151, 1201]), y: new Float32Array([1, 2, 3, 4, 5]), binWidth: 50 };
    paintCovRow(px, 10, 0, 1, cov, slots, 0, chromoBins, colorOf);
    expect(Array.from(px)).toEqual([103, 103, 103, 103, 103, 104, 104, 104, 104, 104]);
  });
  test("layout and lookup", () => {
    const { rows, height } = heatLayout(["c1"], ["a", "b"], 8, 2, 6);
    expect(height).toBe(18);
    expect(rowAtY(rows, 3).id).toBe("c1");
    expect(rowAtY(rows, 10)).toBeNull();
    expect(rowAtY(rows, 15).id).toBe("a");
    expect(rowAtY(rows, 17).id).toBe("b");
    const cov = { x: [1, 11], y: [3, 4], binWidth: 10 };
    expect(cnAt(cov, 5)).toBe(3);
    expect(cnAt(cov, 11)).toBe(4);
    expect(Number.isNaN(cnAt(cov, 25))).toBe(true);
  });
});
