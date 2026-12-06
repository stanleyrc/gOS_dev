import { useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { CF_FIELD_NAMES, cfKeyOfField, cladeFieldColors, lowSupportIds } from "../../helpers/singleCell/cladesFinal";

/**
 * The one shared color map per final-clade label (clade / flat clades / lineage): computed from the store's cells and full tree
 * order (flat clades with TBE < 0.9 in a lighter shade), so the tree, the strip, the CN heat-map annotation and the RNA panels color a clade identically.
 * Returns (field) => { value: hex } for a final-clade field, null for any other field.
 */
export default function useCfFieldColors() {
  const cells = useSelector((s) => s.SingleCell.cells);
  const order = useSelector((s) => s.SingleCell.order);
  const cf = useSelector((s) => s.SingleCell.cladesFinal);
  const doc = cf?.status === "ok" ? cf.data : null;
  const cache = useMemo(() => new Map(), [cells, order, doc]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback(
    (field) => {
      if (!CF_FIELD_NAMES.has(field)) return null;
      if (!cache.has(field)) cache.set(field, cladeFieldColors(cells || [], field, order || [], lowSupportIds(doc, cfKeyOfField(field))));
      return cache.get(field);
    },
    [cache, cells, order, doc]
  );
}
