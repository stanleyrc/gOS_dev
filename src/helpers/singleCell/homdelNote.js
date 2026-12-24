/**
 * Genes listed as homozygously deleted in a cell by read depth (homdel_by, written by gos_sc_homdel_depth.py) while the
 * genome graph drawn for that cell still has copies over the whole gene. Empty when they agree, or when the graph has no value there.
 */
export function deletionsNotDrawn(events, cellId, genome) {
  const intervals = genome?.intervals || [];
  const genes = (events || [])
    .filter((e) => e.homdel_by === "read depth" && `${e.vartype || ""}`.toUpperCase() === "HOMDEL" && `${e.cell_ids || ""}`.split(",").includes(cellId))
    .filter((e) => {
      const [chr, start, end] = [`${e.seqnames}`.replace(/^chr/, ""), +e.start, +e.end];
      const cn = intervals
        .filter((i) => `${i.chromosome}`.replace(/^chr/, "") === chr && i.startPoint <= end && i.endPoint >= start && i.y != null)
        .map((i) => i.y);
      return cn.length > 0 && Math.min(...cn) > 0;
    })
    .map((e) => e.gene);
  return [...new Set(genes)];
}
