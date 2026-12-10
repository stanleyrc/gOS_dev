import { useMemo } from "react";
import { useSelector } from "react-redux";
import { clipLongBranches, longBranchCap, treeForCells } from "../../helpers/singleCell/newick";
import { excludedCellIds } from "../../helpers/singleCell/precompute";
import { useCovQcThresholds } from "./useCovQc";
import { cloneNamesOf, effectiveHiddenClones } from "../../helpers/singleCell/cloneSelect";

/**
 * Displayed tree and row order, shared by every view aligned to the
 * phylogeny: hidden clones and QC-excluded cells (global cell filter) removed
 * (tree re-pruned) and long branches shortened, following the layout preferences.
 */
export default function useTreeView() {
  const { order: fullOrder, cells, tree, layout, patient, groupSel, groupOnly } = useSelector((state) => state.SingleCell);
  const cellById = useMemo(() => new Map(cells.map((c) => [c.cell_id, c])), [cells]);
  const covQcThresholds = useCovQcThresholds();
  const excluded = useMemo(
    () => excludedCellIds(cells, layout.qcExcludeRules, layout.excludedCells, { on: layout.hideLowQc, thresholds: covQcThresholds }),
    [cells, layout.qcExcludeRules, layout.excludedCells, layout.hideLowQc, covQcThresholds]
  );
  // "Show only selected" (final clades row): the listed cells only
  // ({ patient, cells }; saved layouts carry it, so it applies only to the patient it was made on)
  const iso = layout.isolateCells;
  const isolate = useMemo(
    () => (iso && iso.patient === patient?.caseReportId && Array.isArray(iso.cells) && iso.cells.length ? new Set(iso.cells.map(String)) : null),
    [iso, patient]
  );
  // brief 95: "Show selected only": the ticked groups' rows (members and summary rows carry sc_group)
  const onlyGroups = useMemo(() => (groupOnly && groupSel?.length ? new Set(groupSel) : null), [groupOnly, groupSel]);
  const hiddenKey = `${onlyGroups ? [...onlyGroups].join("|") : ""}~${(layout.hiddenClones || []).join("|")}@${(layout.selectedClones || []).join("|")}#${[...excluded].join("|")}!${isolate ? [...isolate].join("|") : ""}`;
  return useMemo(() => {
    const hidden = effectiveHiddenClones(cloneNamesOf(cells), layout.hiddenClones, layout.selectedClones);
    let rows = fullOrder;
    let treeLayout = tree.status === "ok" ? tree.data?.layout || null : null;
    if (hidden.size || excluded.size || isolate || onlyGroups) {
      rows = fullOrder.filter((id) => !hidden.has(cellById.get(id)?.clone_id) && !excluded.has(`${id}`) && (!isolate || isolate.has(`${id}`)) && (!onlyGroups || onlyGroups.has(cellById.get(id)?.sc_group)));
      if (tree.status === "ok" && tree.data?.source) {
        const built = treeForCells(tree.data.source, rows);
        treeLayout = built.layout;
        rows = [...(built.layout?.leaves || []), ...rows.filter((id) => built.unplaced.includes(id))];
      }
    }
    if (treeLayout && layout.clipBranches) treeLayout = clipLongBranches(treeLayout, longBranchCap(treeLayout));
    return { order: rows, treeLayout, cellById, excluded };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullOrder, tree, cellById, hiddenKey, layout.clipBranches]);
}
