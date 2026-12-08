// CN heat-map rows of the track browser: one ImageData pass for hundreds to thousands of rows (cells in tree order
// plus server-side clade rows from gos-cov-tiles/1), each row a line of pixels coloured by copy number, on the same
// x mapping (slots) as every other track. d3-free (jest). Measured ceiling (Chromium): ~0.1 us per row x pixel
// column, so ~700 rows x 1,400 px in 100 ms.
import { lowerBound } from "./trackData";
import { toGlobal } from "./locus";

/**
 * Paint one row (coverage { x (global, sorted), y, binWidth }) into a packed-RGBA Uint32Array of `width` columns:
 * lines y0 .. y0 + h - 1, columns left + slot.x0 .. + slot.width per window. colorOf(cn) -> packed RGBA (NaN = missing
 * colour). Bins narrower than a pixel overwrite left to right (tiles are read at ~1 bin per pixel, so this is rare).
 * Returns the number of pixel columns written.
 */
export function paintCovRow(pixels, width, y0, h, cov, slots, left, chromoBins, colorOf) {
  if (!cov || !cov.x || !cov.x.length || h <= 0) return 0;
  const base = y0 * width;
  const { x, y } = cov;
  const bw = cov.binWidth || 0;
  let written = 0;
  slots.forEach((s) => {
    const w = s.window;
    const g0 = toGlobal(chromoBins, w.chrom, w.start);
    const g1 = toGlobal(chromoBins, w.chrom, w.end);
    if (!Number.isFinite(g0) || !(g1 > g0)) return;
    const span = g1 - g0;
    const c0 = Math.max(0, Math.round(left + s.x0));
    const c1 = Math.min(width, Math.round(left + s.x0 + s.width));
    const k = s.width / span;
    for (let i = lowerBound(x, g0 - bw); i < x.length && x[i] <= g1; i += 1) {
      const a = Math.max(c0, Math.floor(left + s.x0 + (x[i] - g0) * k));
      const b = Math.min(c1, Math.max(a + 1, Math.ceil(left + s.x0 + (x[i] + bw - g0) * k)));
      if (b <= c0 || a >= c1) continue;
      const col = colorOf(y[i]);
      pixels.fill(col, base + a, base + b);
      written += b - a;
    }
  });
  for (let r = 1; r < h; r += 1) pixels.copyWithin(base + r * width, base, base + width);
  return written;
}

/**
 * Row layout of the heat map: clade rows first (cladeH px each), a gap, then cells (cellH px each). Returns
 * { rows: [{ id, kind, y0, h }], height }.
 */
export function heatLayout(cladeIds, cellIds, cladeH = 8, cellH = 2, gap = 6) {
  const rows = [];
  let y = 0;
  (cladeIds || []).forEach((id) => {
    rows.push({ id, kind: "group", y0: y, h: cladeH });
    y += cladeH;
  });
  if (cladeIds?.length && cellIds?.length) y += gap;
  (cellIds || []).forEach((id) => {
    rows.push({ id, kind: "cell", y0: y, h: cellH });
    y += cellH;
  });
  return { rows, height: y };
}

/** The row at a y offset (binary search over rows sorted by y0), or null in a gap. */
export function rowAtY(rows, yy) {
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = rows[mid];
    if (yy < r.y0) hi = mid - 1;
    else if (yy >= r.y0 + r.h) lo = mid + 1;
    else return r;
  }
  return null;
}

/** CN of a coverage row at a global position (the bin containing it), or NaN. */
export function cnAt(cov, g) {
  if (!cov || !cov.x?.length) return NaN;
  const i = lowerBound(cov.x, g + 1) - 1;
  if (i < 0 || g >= cov.x[i] + (cov.binWidth || 0)) return NaN;
  return cov.y[i];
}
