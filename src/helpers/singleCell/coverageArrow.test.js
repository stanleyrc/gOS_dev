/* global BigInt64Array, BigInt */
import { scatterFromColumns } from "./coverageArrow";

describe("scatterFromColumns (typed arrays)", () => {
  test("keeps values, splits x into hi/lo and applies the fit only when y is not CN yet", () => {
    const y = new Float32Array([1, 2, 4]);
    const d = scatterFromColumns(new Float64Array([1, 10001, 3000000001.5]), y, new Float32Array([0, 0, 1]), 2, 1, false);
    expect(d.dataPointsY1).toBeInstanceOf(Float32Array);
    expect(Array.from(d.dataPointsY1)).toEqual([3, 5, 9]);
    expect(Array.from(d.dataPointsY2)).toEqual([1, 2, 4]);
    expect(d.dataPointsXHigh[2] + d.dataPointsXLow[2]).toBeCloseTo(3000000001.5, -3);
    expect(Array.from(d.dataPointsColor)).toEqual([0, 0, 1]);
    expect(d.hasFit).toBe(true);
    const cn = scatterFromColumns(new Float32Array([1, 2, 3]), y, null, NaN, NaN, true);
    expect(cn.dataPointsY1).toBe(cn.dataPointsY2);
    expect(cn.dataPointsColor).toHaveLength(3);
  });
  test("Int64 positions become numbers instead of throwing", () => {
    const d = scatterFromColumns(new BigInt64Array([BigInt(1), BigInt(2), BigInt(3)]), new Float32Array([1, 1, 1]), null, NaN, NaN, false);
    expect(Array.from(d.dataPointsX)).toEqual([1, 2, 3]);
    expect(d.hasFit).toBe(false);
  });
});
