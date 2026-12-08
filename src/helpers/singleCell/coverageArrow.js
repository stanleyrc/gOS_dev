// Coverage-style columns (x, y, color of coverage.arrow / hetsnps.arrow) as scatter-plot inputs, in typed arrays.
// d3-free (jest). jk (track browser perf): the boxed Array.from copies cost ~5x the time and ~2.6x the heap of a 1 kb
// coverage (2.7 M bins: ~300 ms / ~120 MB per unit before, ~50 ms / ~45 MB with typed arrays); every consumer indexes.

/** Int64 Arrow columns arrive as BigInt arrays: plain numbers instead (positions fit a double). */
/* global BigInt64Array, BigUint64Array */
const BIG = [typeof BigInt64Array !== "undefined" ? BigInt64Array : null, typeof BigUint64Array !== "undefined" ? BigUint64Array : null].filter(Boolean);
export const numericColumn = (v) => (BIG.some((T) => v instanceof T) ? Float64Array.from(v, Number) : v);

/**
 * { dataPointsX, dataPointsXHigh, dataPointsXLow, dataPointsY1, dataPointsY2, dataPointsColor, hasFit }.
 * y becomes copy number with slope / intercept when both are given, unless inCn (y already is copy number).
 */
export function scatterFromColumns(xIn, yIn, colorIn, slope, intercept, inCn = false) {
  const counts = numericColumn(yIn);
  const dataPointsX = numericColumn(xIn);
  const hasFit = inCn || (Number.isFinite(slope) && Number.isFinite(intercept));
  const n = dataPointsX.length;
  const dataPointsXHigh = new Float32Array(n);
  const dataPointsXLow = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const v = dataPointsX[i];
    const hi = Math.fround(v);
    dataPointsXHigh[i] = hi;
    dataPointsXLow[i] = v - hi;
  }
  let dataPointsY1 = counts;
  if (hasFit && !inCn) {
    dataPointsY1 = new Float32Array(counts.length);
    for (let i = 0; i < counts.length; i += 1) dataPointsY1[i] = counts[i] * slope + intercept;
  }
  return {
    dataPointsX,
    dataPointsXHigh,
    dataPointsXLow,
    dataPointsY1,
    dataPointsY2: counts,
    dataPointsColor: colorIn ? numericColumn(colorIn) : new Float32Array(n),
    hasFit,
  };
}
