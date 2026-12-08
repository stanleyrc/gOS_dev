import {
  applyGroups,
  groupBlockOrder,
  groupsOf,
  groupIdOfSummary,
  isSummaryId,
  readGroupOrder,
  readGroupPick,
  readGroupView,
  readSummaryRows,
  summaryCells,
  summaryGenome,
  summaryIdOf,
  writeGroupState,
  groupOfCell,
  focusCellOf,
  readGroupOnly,
  readGrouping,
  resolveGrouping,
  cardViewsOf,
} from "./groupGraphs";

const groups = groupsOf([
  { id: "c1", label: "clone c1", color: "#111111", cells: ["a", "c"], n_cells: 2, graph: "T0/PB_c1", ploidy: 2.5, segments: { c: ["1"], s: [1], e: [100], y: [3] } },
  { id: "c2", label: "clone c2", cells: ["b"], graph: "T0/PB_c2", segments: { c: ["1", "2"], s: [1, 1], e: [100, 50], y: [2, 4] } },
]);

test("URL state: view, pick (unbounded, known ids), summary rows, order", () => {
  expect(readGroupView("")).toBe("both");
  expect(readGroupView("?view=both")).toBe("both");
  expect(readGroupView("?view=nonsense")).toBe("both");
  expect(readGroupView("?view=cells")).toBe("cells");
  expect(readGroupPick("?group=c1,c2,c3,c4")).toEqual(["c1", "c2", "c3", "c4"]);
  expect(readGroupPick("?groups=c2,c1")).toEqual(["c2", "c1"]);
  expect(readGroupPick("?group=c1,zz", ["c1", "c2"])).toEqual(["c1"]);
  expect(readSummaryRows("")).toBe(true);
  expect(readSummaryRows("?gsum=0")).toBe(false);
  expect(readGroupOrder("?gorder=tree")).toBe("tree");
  expect(readGroupOrder("", "tree")).toBe("tree");
  expect(readGroupOrder("?gorder=groups", "tree")).toBe("groups");
  expect(readGroupOrder("", null)).toBe("groups");
  expect(readGroupOrder("")).toBe("groups");
  expect(writeGroupState("?dataset=x&view=cells", { view: "both", pick: [] })).toBe("?dataset=x");
  expect(writeGroupState("?dataset=x", { view: "cells", pick: [] })).toBe("?dataset=x&view=cells");
  expect(writeGroupState("?dataset=x", { view: "graphs", pick: ["c1", "c2"] })).toBe("?dataset=x&view=graphs&group=c1%2Cc2");
});

test("summary ids round-trip", () => {
  expect(isSummaryId(summaryIdOf("c1"))).toBe(true);
  expect(groupIdOfSummary(summaryIdOf("c1"))).toBe("c1");
  expect(isSummaryId("a")).toBe(false);
});

test("members take the group as clone; summary pseudo-cells carry ploidy and graph folder", () => {
  const cells = [{ cell_id: "a", clone_id: "Cells" }, { cell_id: "b", clone_id: "Cells" }, { cell_id: "z", clone_id: "Cells" }];
  const { cells: out, clones } = applyGroups(cells, groups);
  expect(out.map((c) => c.clone_id)).toEqual(["clone c1", "clone c2", "Cells"]);
  expect(out[0].sc_group).toBe("c1");
  expect(clones).toEqual([{ clone_id: "clone c1", color: "#111111" }]);
  const sums = summaryCells(groups, "P");
  expect(sums.map((c) => c.cell_id)).toEqual([summaryIdOf("c1"), summaryIdOf("c2")]);
  expect(sums[0]).toMatchObject({ clone_id: "clone c1", ploidy: 2.5, source_unit: "T0/PB_c1", group_summary: true });
  expect(sums[1].ploidy).toBe(null);
});

test("group blocks: summary first, members in the given order, ungrouped last", () => {
  expect(groupBlockOrder(["z", "c", "b", "a"], groups)).toEqual([summaryIdOf("c1"), "c", "a", summaryIdOf("c2"), "b", "z"]);
  expect(groupBlockOrder(["z", "c", "b", "a"], groups, { summary: false })).toEqual(["c", "a", "b", "z"]);
});

test("summary genome from segments", () => {
  const g = summaryGenome(groups[1].segments);
  expect(g.intervals).toHaveLength(2);
  expect(g.intervals[1]).toMatchObject({ chromosome: "2", startPoint: 1, endPoint: 50, y: 4, type: "interval" });
  expect(summaryGenome(null)).toBe(null);
});

test("brief 82: a clicked cell's group and the focus cell of a selection change", () => {
  expect(groupOfCell(groups, "b").id).toBe("c2");
  expect(groupOfCell(groups, "zz")).toBe(null);
  expect(groupOfCell(groups, summaryIdOf("c1"))).toBe(null);
  expect(focusCellOf([], ["a"])).toBe("a");
  expect(focusCellOf(["a"], ["a", "b"])).toBe("b");
  expect(focusCellOf(["a", "b"], ["a"])).toBe("a");
  expect(focusCellOf(["a"], [summaryIdOf("c1")])).toBe(null);
  expect(focusCellOf(["a"], [])).toBe(null);
});

test("brief 95: only / grouping / card views", () => {
  expect(readGroupOnly("?only=1")).toBe(true);
  expect(readGroupOnly("?only=0")).toBe(false);
  expect(readGrouping("?gby=joint")).toBe("joint");
  expect(readGrouping("")).toBe(null);
  expect(writeGroupState("?groups=a,b&only=1", { view: "both", pick: ["a", "b"], only: true })).toBe("?group=a%2Cb&only=1");
  expect(writeGroupState("?group=a&only=1", { view: "both", pick: [], only: true })).toBe("");
  expect(writeGroupState("?group=a&only=1", { view: "both", pick: ["a"], only: false })).toBe("?group=a");
  const bundle = { groups: [{ id: "p1", graph: "g" }, { id: "p2" }], groupings: [{ id: "pc", label: "plate x clade" }, { id: "j", label: "joint", note: "rows only", groups: [{ id: "j1" }] }] };
  expect(resolveGrouping(bundle, null)).toMatchObject({ active: "pc", groups: bundle.groups });
  const j = resolveGrouping(bundle, "j");
  expect(j.active).toBe("j");
  expect(j.groups.map((g) => g.id)).toEqual(["j1"]);
  expect(j.groupings.map((g) => [g.id, g.nGroups, g.nGraphs])).toEqual([["pc", 2, 1], ["j", 1, 0]]);
  expect(resolveGrouping({ groups: [{ id: "x" }] }).groupings).toEqual([]);
  expect(cardViewsOf({ card_views: { cells: "A", pseudobulks: "B" } })).toEqual({ cells: "A", pseudobulks: "B", label: null });
  expect(cardViewsOf(null, { card_views: '{"cells": "A", "pseudobulks": "B"}' })).toMatchObject({ pseudobulks: "B" });
  expect(cardViewsOf({ card_views: "x" }, {})).toBe(null);
});
