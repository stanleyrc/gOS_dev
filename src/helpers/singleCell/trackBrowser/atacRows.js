// ATAC rows of the track browser (tab 21): a group's bigWig records (0-based half-open { start, end, value }) as
// bars on the browser's own slots, so accessibility shares the exact x of the CN tiles, junction arcs and reads.
// d3-free (jest).
import { bpToPx } from "./locus";

/** A window (1-based inclusive) as a bigWig region (0-based half open) and its bp per pixel. */
export const slotRegion = (slot) => ({
  chrom: slot.window.chrom,
  start: Math.max(0, slot.window.start - 1),
  end: slot.window.end,
  bpPerPixel: (slot.window.end - slot.window.start + 1) / Math.max(1, slot.width),
});

/**
 * Records inside a slot as pixel bars [{ px, w, v }] relative to the slot's x0; records narrower than a pixel that
 * fall in the same column keep their maximum (peaks stay visible when zoomed out).
 */
export function atacBars(values, slot) {
  const cols = new Map();
  (values || []).forEach((r) => {
    if (!Number.isFinite(r.value)) return;
    const a = bpToPx(slot, r.start + 1);
    const b = bpToPx(slot, r.end + 1);
    if (b < 0 || a > slot.width) return;
    const x0 = Math.max(0, a);
    const x1 = Math.min(slot.width, b);
    if (x1 - x0 >= 1) {
      cols.set(`r${x0}`, { px: x0, w: x1 - x0, v: r.value });
      return;
    }
    const c = Math.floor(x0);
    const prev = cols.get(c);
    if (!prev || r.value > prev.v) cols.set(c, { px: c, w: 1, v: r.value });
  });
  return [...cols.values()].sort((p, q) => p.px - q.px);
}

/** The q-quantile of bar values (robust row maximum; 1 when empty or all zero). */
export function robustMax(bars, q = 0.99) {
  const v = bars.map((b) => b.v).filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return 1;
  return v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))] || 1;
}
