// Single-Cell heat map height (brief ho). "auto" (Fit): rows of at most 4 px (at least 1 px), capped so the tree, heat
// map and strips fit one screen: the viewport minus FIT_RESERVE px for the card toolbar, column labels and axis.
// A number = that many px per row. d3-free.
export const FIT_RESERVE = 470; // sticky genome header (~140) + card toolbars and strip labels (~260) + axis (~70)

export function fitHeatmapHeight(nRows, rowHeight = "auto", viewportH = 900) {
  const n = Math.max(1, Number(nRows) || 1);
  if (rowHeight !== "auto") return Math.min(6000, Math.max(160, n * Number(rowHeight)));
  const room = Math.max(240, (Number(viewportH) || 900) - FIT_RESERVE);
  return Math.round(Math.max(160, Math.min(n * 4, room)));
}
