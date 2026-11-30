import { useCallback, useMemo } from "react";
import { useSelector } from "react-redux";
import { CF_FIELD_NAMES, cladeFieldColors } from "../../helpers/singleCell/cladesFinal";

/**
 * The one shared color map per final-clade label (clade / flat clades / lineage): computed from the store's cells and full tree
 * order, so the tree, the strip, the CN heat-map annotation and the RNA panels color a clade identically.
 * Returns (field) => { value: hex } for a final-clade field, null for any other field.
 */
export default function useCfFieldColors() {
  const cells = useSelector((s) => s.SingleCell.cells);
  const order = useSelector((s) => s.SingleCell.order);
  const cache = useMemo(() => new Map(), [cells, order]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback(
    (field) => {
      if (!CF_FIELD_NAMES.has(field)) return null;
      if (!cache.has(field)) cache.set(field, cladeFieldColors(cells || [], field, order || []));
      return cache.get(field);
    },
    [cache, cells, order]
  );
}
