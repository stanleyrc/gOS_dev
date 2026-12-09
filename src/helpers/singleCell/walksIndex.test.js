import { PASS_RULE, PASS_LABEL, amplifiedHidden, isPassRow, walkPassFilter, walkRecurrentFilter, recurrentHidden, rowInDataset, rowOpenable, WALKS_FILTER_DEFAULTS, parseWalkFilters, passesWalkFilters, rowNames, selectWalkRows, sortWalkRows, walkRowCounts, walkRowHref, withWalkFilters } from "./walksIndex";

// synthetic rows only
const rows = [
  { key: "a", tumor: "PT1", report: "PT1_v2", canonical_report: true, walk_set: "current", gos_id: "10", display_name: "ecX", aliases: ["X 1", "n1_sum1"], status: "curated", circular: true, n_cells: 50, total_copies: 900, median_copies: 12, genes: ["GENEA", "GENEB"], driver_genes: ["GENEA"], linkable: true },
  { key: "b", tumor: "PT1", report: "PT1_v2", canonical_report: true, walk_set: "current", gos_id: "11", display_name: "X 2", aliases: [], status: "unchecked", circular: false, n_cells: 3, total_copies: 6, median_copies: 2, genes: [], driver_genes: [], linkable: true },
  { key: "c", tumor: "PT2", report: "PT2_old", canonical_report: false, walk_set: "current", gos_id: "sp1_c1_k1", display_name: "PT2 sp1 comp1", aliases: ["sp1 Y"], status: "figure", circular: true, n_cells: 20, total_copies: null, median_copies: null, genes: ["GENEC"], driver_genes: [], linkable: true },
  { key: "d", tumor: "PT2", report: null, walk_set: "figure", gos_id: null, display_name: "Scar", aliases: [], status: "figure", circular: false, n_cells: null, genes: [], driver_genes: [], linkable: false },
  { key: "e", tumor: "PT1", report: "PT1_v2", canonical_report: true, walk_set: "regen_261208", gos_id: "r1", display_name: "X 1", aliases: [], status: "unchecked", circular: true, n_cells: 40, total_copies: 500, median_copies: 10, max_copies: 30, footprint_kb: 500, genes: ["GENEA"], driver_genes: ["GENEA"], linkable: false },
];

describe("walksIndex filters", () => {
  it("passes everything with the defaults", () => {
    expect(rows.filter((r) => passesWalkFilters(r, WALKS_FILTER_DEFAULTS))).toHaveLength(5);
  });
  it("filters by tumor, circular, thresholds, status and walk set", () => {
    const f = { ...WALKS_FILTER_DEFAULTS, tumors: ["PT1"], circularOnly: true, minCells: 10, walkSets: ["current"] };
    expect(selectWalkRows(rows, f).map((r) => r.key)).toEqual(["a"]);
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, minTotal: 100 }).map((r) => r.key)).toEqual(["a", "e"]);
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, minMedian: 11 }).map((r) => r.key)).toEqual(["a"]);
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, statuses: ["figure"] }).map((r) => r.key).sort()).toEqual(["c", "d"]);
  });
  it("searches genes / drivers and every name", () => {
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, gene: "genec" }).map((r) => r.key)).toEqual(["c"]);
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, name: "n1_sum" }).map((r) => r.key)).toEqual(["a"]);
    expect(selectWalkRows(rows, { ...WALKS_FILTER_DEFAULTS, name: "sp1 y" }).map((r) => r.key)).toEqual(["c"]);
    expect(rowNames(rows[0])).toEqual(["ecX", "X 1", "n1_sum1"]);
  });
});

describe("walksIndex sorting and counts", () => {
  it("sorts numbers with missing values last both ways", () => {
    expect(sortWalkRows(rows, "total_copies", true).map((r) => r.key)).toEqual(["a", "e", "b", "c", "d"]);
    expect(sortWalkRows(rows, "total_copies", false).map((r) => r.key).slice(0, 3)).toEqual(["b", "e", "a"]);
  });
  it("sorts by status and name", () => {
    expect(sortWalkRows(rows, "status", false)[0].key).toBe("a");
    expect(sortWalkRows(rows, "display_name", false)[0].display_name).toBe("ecX");
  });
  it("counts rows per status and tumor", () => {
    const c = walkRowCounts(rows);
    expect(c.n).toBe(5);
    expect(c.status).toEqual({ curated: 1, unchecked: 2, figure: 2 });
    expect(c.tumor.PT1).toBe(3);
  });
});

describe("walksIndex URL state", () => {
  it("round-trips filters and keeps other parameters", () => {
    const f = { ...WALKS_FILTER_DEFAULTS, tumors: ["PT1", "PT2"], circularOnly: true, minCells: 5, minTotal: 10, minMedian: 2, gene: "EGFR", name: "ec", statuses: ["curated"], walkSets: ["current"], sort: "total_copies", desc: false };
    const s = withWalkFilters("?dataset=x&scview=walks", f);
    expect(s).toContain("dataset=x");
    expect(parseWalkFilters(s)).toEqual(f);
  });
  it("writes nothing for the defaults", () => {
    expect(withWalkFilters("?scview=walks", WALKS_FILTER_DEFAULTS)).toBe("?scview=walks");
    expect(parseWalkFilters("?wstatus=bogus,curated").statuses).toEqual(["curated"]);
  });
});

describe("walkRowHref", () => {
  it("links canonical rows in the current dataset to tab 14 with the walk", () => {
    expect(walkRowHref(rows[0], { dataset: "ds-clean" })).toBe("?dataset=ds-clean&report=PT1_v2&tab=14&walk=10");
  });
  it("uses the full dataset for non-canonical reports and carries the walk set", () => {
    expect(walkRowHref(rows[2], { dataset: "ds-clean", fallbackDataset: "ds" })).toBe("?dataset=ds&report=PT2_old&tab=14&walk=sp1_c1_k1");
    expect(walkRowHref({ ...rows[4], linkable: true }, { dataset: "ds" })).toContain("walkset=regen_261208");
  });
  it("gives no link for share-only rows; regenerated-set rows open with their walk set", () => {
    expect(walkRowHref(rows[3], { dataset: "ds" })).toBeNull();
    expect(walkRowHref(rows[4], { dataset: "ds" })).toBe("?dataset=ds&report=PT1_v2&tab=14&walk=r1&walkset=regen_261208");
    expect(walkRowHref({ ...rows[4], walk_set: "other_set" }, { dataset: "ds" })).toBeNull();
    expect(rowOpenable({ ...rows[4], gos_id: null })).toBe(false);
  });
});

describe("PASS walks (max >= 10 in a cell, total >= 20, span >= 100 kb)", () => {
  const regen = [
    { key: "r1", tumor: "PT1", walk_set: "regen_261208", n_cells: 279, total_copies: 300, max_copies: 6, footprint_kb: 900 }, // wide, low copy
    { key: "r2", tumor: "PT1", walk_set: "regen_261208", n_cells: 1, total_copies: 25, max_copies: 25, footprint_kb: 5500 }, // 1 carrier: no carrier rule
    { key: "r3", tumor: "PT1", walk_set: "regen_261208_c11final", n_cells: 2, total_copies: 160, max_copies: 80, footprint_kb: 60 }, // too short
    { key: "r4", tumor: "PT1", walk_set: "regen_261208", n_cells: 4, total_copies: 4, max_copies: 1, walk_total_copies: 40, walk_max_copies: 12, span_mb: 0.2 }, // walk-level copies win; span from span_mb
    { key: "c1", tumor: "PT1", walk_set: "current", n_cells: 3, total_copies: 3, max_copies: 1 },
  ];
  it("applies the rule and lists every failed criterion", () => {
    expect(PASS_RULE).toEqual({ minMax: 10, minTotal: 20, minSpanKb: 100 });
    expect(PASS_LABEL).toBe("PASS walks only (max ≥ 10 copies in a cell, ≥ 20 copies in total, span ≥ 100 kb)");
    expect(regen.map((r) => isPassRow(r))).toEqual([false, true, false, true, false]);
    expect(walkPassFilter(regen[0])).toEqual({ status: "FAIL", reason: "max < 10" });
    expect(walkPassFilter(regen[2]).reason).toBe("span < 100 kb");
    expect(walkPassFilter(regen[4]).reason).toBe("max < 10; total < 20; span < 100 kb");
    expect(walkPassFilter({}).status).toBe("FAIL");
  });
  it("auto hides only failing regenerated-set rows; on / off override; counts what it hides", () => {
    expect(selectWalkRows(regen, WALKS_FILTER_DEFAULTS).map((r) => r.key).sort()).toEqual(["c1", "r2", "r4"]);
    expect(amplifiedHidden(regen, WALKS_FILTER_DEFAULTS)).toBe(2);
    expect(selectWalkRows(regen, { ...WALKS_FILTER_DEFAULTS, amplified: "on" }).map((r) => r.key).sort()).toEqual(["r2", "r4"]);
    expect(selectWalkRows(regen, { ...WALKS_FILTER_DEFAULTS, amplified: "off" })).toHaveLength(5);
    expect(amplifiedHidden(regen, { ...WALKS_FILTER_DEFAULTS, amplified: "off" })).toBe(0);
  });
  it("recurrent only (on by default) hides rows failing the recurrent filter; rows without it are kept", () => {
    const rr = [
      { key: "a", walk_set: "regen_x", filter_recurrent: "PASS", total_copies: 50, max_copies: 20, footprint_kb: 300 },
      { key: "b", walk_set: "regen_x", filter_recurrent: "FAIL", filter_recurrent_reason: "single cell", total_copies: 50, max_copies: 20, footprint_kb: 300 },
      { key: "c", walk_set: "current" },
    ];
    expect(WALKS_FILTER_DEFAULTS.recurrentOnly).toBe(true);
    expect(selectWalkRows(rr, WALKS_FILTER_DEFAULTS).map((r) => r.key)).toEqual(["a", "c"]);
    expect(selectWalkRows(rr, { ...WALKS_FILTER_DEFAULTS, recurrentOnly: false })).toHaveLength(3);
    expect(recurrentHidden(rr, WALKS_FILTER_DEFAULTS)).toBe(1);
    expect(walkRecurrentFilter(rr[1])).toEqual({ status: "FAIL", reason: "single cell" });
    expect(walkRecurrentFilter(rr[2])).toBeNull();
    expect(parseWalkFilters("").recurrentOnly).toBe(true);
    expect(parseWalkFilters("?wrec=0").recurrentOnly).toBe(false);
    expect(withWalkFilters("", { ...WALKS_FILTER_DEFAULTS, recurrentOnly: false })).toBe("?wrec=0");
    expect(withWalkFilters("", WALKS_FILTER_DEFAULTS)).toBe("");
  });
  it("keeps the toggle in the URL", () => {
    expect(parseWalkFilters(withWalkFilters("", { ...WALKS_FILTER_DEFAULTS, amplified: "off" })).amplified).toBe("off");
    expect(withWalkFilters("", WALKS_FILTER_DEFAULTS)).toBe("");
    expect(parseWalkFilters("?wamp=bogus").amplified).toBe("auto");
  });
});

describe("links stay in the current dataset when it holds the report", () => {
  it("uses the dataset's report list over the index flag", () => {
    const regen = { report: "PT1_v2", canonical_report: false, walk_set: "regen_261208", gos_id: "r1", linkable: false };
    expect(rowInDataset(regen, ["PT1_v2", "PT2"])).toBe(true);
    expect(rowInDataset(regen, new Set(["PT2"]))).toBe(false);
    expect(rowInDataset(regen)).toBe(false);
    expect(walkRowHref(regen, { dataset: "ds-clean", reports: ["PT1_v2"] })).toContain("dataset=ds-clean");
    expect(walkRowHref(regen, { dataset: "ds-clean", fallbackDataset: "ds", reports: ["PT9"] })).toContain("dataset=ds&");
  });
});
