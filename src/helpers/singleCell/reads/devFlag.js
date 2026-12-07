// Dev flag for the gOS read viewer prototype (feature/reads-viewer-proto). Off unless the URL asks:
//   readsproto=1                      show the gOS read track beside igv.js in the cell reads panel
//   readsat=chr5:110129192            open the cell reads panel at this site on load (Single-Cell tab)
//   readscells=<cell>,<cell>          cells (case folders) to show there
//   readsbam=<url>&readsbamname=<n>   one extra BAM (relative to the app or absolute URL, .bai beside it)
// d3-free so it can be unit tested.

export function readsProtoFlags(search = typeof window === "undefined" ? "" : window.location.search) {
  const p = new URLSearchParams(search);
  const on = p.get("readsproto") === "1";
  if (!on) return { on: false, at: null, cells: [], bam: null };
  const m = /^(?:chr)?([0-9XYM]+):([\d,]+)$/i.exec(`${p.get("readsat") || ""}`.trim());
  const at = m ? { chromosome: m[1], position: +m[2].replace(/,/g, "") } : null;
  const cells = `${p.get("readscells") || ""}`.split(",").map((s) => s.trim()).filter(Boolean);
  const url = `${p.get("readsbam") || ""}`.trim();
  const bam = url && /\.bam$/i.test(url) && !/^javascript:/i.test(url) ? { url, name: p.get("readsbamname") || url.split("/").pop() } : null;
  return { on, at, cells, bam };
}

/** igv.js-style track config for the extra BAM (same object feeds igv.js and the gOS view). */
export const extraBamTrack = (bam) =>
  bam ? { id: `extra:${bam.url}`, name: bam.name, url: bam.url, indexURL: `${bam.url}.bai`, format: "bam", type: "alignment", height: 260 } : null;
