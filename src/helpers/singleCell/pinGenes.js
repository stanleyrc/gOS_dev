// d3-free helpers for the gene-pin Select shared by the heatmap toolbar and
// the cell-tracks toggle row (both read/write layout.pinnedGenes).

/** Select options from the Genes.optionsList ({label, value}) entries. */
export const geneSelectOptions = (optionsList) =>
  (optionsList || []).filter((o) => o && o.label != null).map((o) => ({ value: o.label, label: o.label }));

/** Case-insensitive prefix match used as the Select filter. */
export const genePrefixMatch = (input, option) =>
  `${option && option.value != null ? option.value : ""}`.toUpperCase().startsWith(`${input || ""}`.toUpperCase());

/** Gene midpoint (genome place) of each pinned gene, from the Genes store arrays; genes not in the list get mid null. */
export const pinnedGeneMids = (pinned, optionsList, starts, ends) => {
  const indexOf = new Map((optionsList || []).filter((o) => o && o.label != null).map((o) => [o.label, o.value]));
  return (pinned || []).map((gene) => {
    const i = indexOf.get(gene);
    const s = i == null ? NaN : Number(starts?.[i]);
    const e = i == null ? NaN : Number(ends?.[i]);
    return { gene, mid: Number.isFinite(s) && Number.isFinite(e) ? (s + e) / 2 : null };
  });
};

/** True when a genome place lies inside one of the shown domains ([startPlace, endPlace] pairs). */
export const placeInDomains = (place, domains) =>
  place != null && (domains || []).some((d) => Array.isArray(d) && place >= d[0] && place <= d[1]);

/** The chromosome entry of chromoBins holding a genome place, or null. */
const chromoOf = (place, chromoBins) =>
  Object.entries(chromoBins || {}).find(([, c]) => c && place >= c.startPlace && place <= c.endPlace) || null;

/** "chr8:128.75 Mb" for a genome place (chromosome names as the dataset writes them). */
export const placeToLocus = (place, chromoBins) => {
  const hit = place == null ? null : chromoOf(place, chromoBins);
  if (!hit) return "position unknown";
  const [chr, c] = hit;
  const pos = place - c.startPlace + (c.startPoint || 0);
  return `${chr}:${(pos / 1e6).toFixed(2)} Mb`;
};

/** A domain of +/- `half` bases around a genome place, clipped to its chromosome (for "go to the pinned gene"). */
export const domainAround = (place, chromoBins, half = 1e6) => {
  const hit = place == null ? null : chromoOf(place, chromoBins);
  if (!hit) return null;
  const c = hit[1];
  return [Math.max(c.startPlace, Math.round(place - half)), Math.min(c.endPlace, Math.round(place + half))];
};
