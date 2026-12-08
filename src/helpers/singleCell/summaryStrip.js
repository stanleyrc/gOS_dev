// Brief h102: the pseudobulk (group summary) strip above the cell heatmap draws the same matrix as the heatmap, so it
// must follow every pan / zoom in the same frame as the heatmap.

/**
 * CSS transform that previews `next` while `current` is drawn (one region shown on both sides): the drawn canvas is
 * shifted and scaled so its content lines up with the new region until the region is committed and redrawn.
 * Returns null when the preview does not apply (several regions, or a different number of regions).
 */
export function previewTransform(current, next, width) {
  if (!current || !next || current.length !== 1 || next.length !== 1) return null;
  const [a0, a1] = current[0];
  const [b0, b1] = next[0];
  const span = Math.max(1, b1 - b0);
  const scale = (a1 - a0) / span;
  const tx = ((a0 - b0) * width) / span;
  return `translateX(${tx}px) scaleX(${scale})`;
}

/**
 * Column lookup and color function of a subset of the heatmap's rows (strip row k shows heatmap row rows[k]).
 * Call once per matrix / row set (e.g. in useMemo) so the strip's canvas only redraws when its content changes,
 * not on every render (each pan step re-renders the panel to move the preview).
 */
export function subsetRows(cols, colorAt, rows) {
  return {
    cols: typeof cols === "function" ? (r) => cols(rows[r]) : cols,
    colorAt: (r, c) => colorAt(rows[r], c),
  };
}
