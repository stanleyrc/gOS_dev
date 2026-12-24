import {
  combineVerdicts,
  statusForFootprint,
  statusForEvent,
  isEcdnaEvent,
  footprintOf,
  cladeRows,
  cladeSummary,
  statusLines,
  statusHoverText,
  dotPlotLayout,
  VERDICT_TEXT,
  varMeanOf,
  combineVarMean,
} from "./ecdnaStatus";

// synthetic fixture (no patient data)
const g = (group, call, extra = {}) => ({ group, call, n_group: 20, n_carriers: 12, median: 40, cv: 0.3, D: 5, D_lo: 2, D_hi: 9, D_sib: 4, loss_frac: 0, ...extra });
const doc = {
  format: "gos-sc-ecdna-status/1",
  cells: ["c0", "c1", "c2", "c3", "c4", "c5"],
  sphase: [0, 0, 0, 0, 0, 1],
  clade_cells: { P_n2: [0, 1, 2], P_n3: [3, 4, 5] },
  amplicons: [
    { id: "amp1", kind: "amplicon", chrom: "12", start: 1000000, end: 2000000, label: "MDM2", verdict: "mixed", groups: [g("ALL", "unstable"), g("P_n2", "unstable", { D: 30 }), g("P_n3", "stable", { D: 0, D_lo: -0.2, D_hi: 0.2 }), g("P_n9", "not enough")], values: [10, 40, 90, 50, 51, 300] },
    { id: "amp1:MDM2", kind: "gene", chrom: "12", start: 1500000, end: 1600000, verdict: "mixed", groups: [] },
    { id: "amp2", kind: "amplicon", chrom: "7", start: 5000000, end: 6000000, label: "EGFR", verdict: "ecDNA-like", groups: [g("ALL", "unstable")] },
    { id: "amp3", kind: "amplicon", chrom: "7", start: 9000000, end: 9500000, label: "", verdict: "not enough", groups: [] },
  ],
};

describe("ecdnaStatus", () => {
  it("combines verdicts", () => {
    expect(combineVerdicts(["ecDNA-like", "not enough"])).toBe("ecDNA-like");
    expect(combineVerdicts(["ecDNA-like", "chromosomal / integrated"])).toBe("mixed");
    expect(combineVerdicts(["nested"])).toBe("mixed");
    expect(combineVerdicts(["indeterminate", "not enough"])).toBe("indeterminate");
    expect(combineVerdicts(["not enough"])).toBe("not enough");
    expect(combineVerdicts([])).toBeNull();
  });

  it("matches amplicons by footprint overlap, ignoring gene rows", () => {
    const s = statusForFootprint(doc, "12:1200000-1300000");
    expect(s.verdict).toBe("mixed");
    expect(s.text).toBe("mixed");
    expect(s.amplicons.map((a) => a.id)).toEqual(["amp1"]);
    const s7 = statusForFootprint(doc, "7:1-159000000");
    expect(s7.amplicons).toHaveLength(2);
    expect(s7.verdict).toBe("ecDNA-like");
    expect(statusForFootprint(doc, "3:1-100")).toBeNull();
    expect(statusForFootprint(null, "12:1-1000000000")).toBeNull();
  });

  it("only labels gGnome DM / Cpxdm events", () => {
    const dm = { event: { vartype: "DM", Genome_Location: "12:1-1500000" } };
    const tic = { event: { vartype: "TIC", Genome_Location: "12:1-1500000" } };
    const fam = { event: { vartype: "rDup" }, family: { dominant: { vartype: "Cpxdm", Genome_Location: "7:5500000-5600000" }, footprint: "7:5500000-5600000" } };
    expect(isEcdnaEvent(dm)).toBe(true);
    expect(isEcdnaEvent(tic)).toBe(false);
    expect(isEcdnaEvent(fam)).toBe(true);
    expect(footprintOf(fam)).toBe("7:5500000-5600000");
    expect(statusForEvent(doc, dm).verdict).toBe("mixed");
    expect(statusForEvent(doc, tic)).toBeNull();
    expect(statusForEvent(doc, fam).text).toBe(VERDICT_TEXT["ecDNA-like"]);
    expect(VERDICT_TEXT["chromosomal / integrated"]).toBe("stable (chromosomal/integrated)");
  });

  it("orders clade rows and summarises", () => {
    const rows = cladeRows(doc.amplicons[0]);
    expect(rows[0].key).toBe("ALL");
    expect(rows.map((r) => r.key)).not.toContain("P_n9");
    expect(rows.find((r) => r.key === "P_n3").clade).toBe("n3");
    expect(cladeSummary(doc.amplicons[0])).toBe("ecDNA-like in n2; stable in n3");
    const lines = statusLines(statusForFootprint(doc, "12:1-1000000000"));
    expect(lines[0]).toBe("ecDNA call (var/mean): not available; D check: mixed");
    expect(lines[1]).toMatch(/chr12:1\.0-2\.0 Mb \(MDM2\): var\/mean not available; D check mixed; ecDNA-like in n2; stable in n3; all cells D 5/);
    expect(statusHoverText(null)).toBe("");
  });

  it("lays out the per-clade dot plot without S-phase cells", () => {
    const L = dotPlotLayout(doc, doc.amplicons[0], { width: 300, height: 200 });
    expect(L.available).toBe(true);
    expect(L.groups.map((x) => x.key)).toEqual(["ALL", "P_n2", "P_n3"]);
    expect(L.groups[0].points).toHaveLength(5); // c5 is S-phase
    expect(L.groups[2].points.map((p) => p.cell)).toEqual(["c3", "c4"]);
    const ys = L.groups[1].points.map((p) => p.y);
    expect(ys[0]).toBeGreaterThan(ys[2]); // CN 10 drawn below CN 90
    expect(L.yTicks.length).toBeGreaterThan(1);
    expect(dotPlotLayout(doc, doc.amplicons[2]).available).toBe(false);
    expect(dotPlotLayout({ amplicons: [] }, doc.amplicons[0]).reason).toMatch(/not in this/);
  });
});

describe("ecdnaHoverLines", () => {
  it("dedupes by amplicon set and skips non-DM", () => {
    const { ecdnaHoverLines } = require("./ecdnaStatus");
    const items = [{ event: { vartype: "DM", Genome_Location: "12:1-1500000" } }, { event: { vartype: "DM", Genome_Location: "12:1200000-1300000" } }, { event: { vartype: "TIC", Genome_Location: "7:5000000-5100000" } }];
    const lines = ecdnaHoverLines(items, doc);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^ecDNA call \(var\/mean\): not available; D check: mixed/);
    expect(ecdnaHoverLines(items, null)).toEqual([]);
  });
});

describe("var/mean display", () => {
  const amp = (extra) => ({ id: "a", kind: "amplicon", chrom: "1", start: 1, end: 100, verdict: "mixed", groups: [], ...extra });
  it("reads var/mean fields and renders missing as not available", () => {
    expect(varMeanOf(amp({ cn_var_mean: 12.5, varmean_call: "ecDNA-like" }))).toMatchObject({ available: true, value: 12.5, call: "ecDNA-like" });
    expect(varMeanOf(amp({}))).toMatchObject({ available: false, call: "not available" });
    expect(varMeanOf(amp({ cn_var_mean: 2, varmean_call: "not callable (< 10 carriers)" })).color).toBe("default");
  });
  it("combines calls, ecDNA-like first", () => {
    const a = amp({ cn_var_mean: 1, varmean_call: "not ecDNA-like (stable)" });
    const b = amp({ cn_var_mean: 9, varmean_call: "ecDNA-like" });
    expect(combineVarMean([a, b])).toMatchObject({ call: "ecDNA-like", value: 9 });
    expect(combineVarMean([a]).call).toBe("not ecDNA-like (stable)");
    expect(combineVarMean([amp({})]).available).toBe(false);
  });
  it("puts var/mean first in the chip text and tooltip, D as check", () => {
    const d = { amplicons: [amp({ cn_var_mean: 9, varmean_call: "ecDNA-like", groups: [{ group: "ALL", call: "stable", D: 0.1, D_lo: 0, D_hi: 0.2 }] })] };
    const st = statusForFootprint(d, "1:1-100");
    expect(st.chipText).toMatch(/^var\/mean 9\.00: ecDNA-like \(D check: mixed\)$/);
    expect(statusLines(st)[0]).toMatch(/^ecDNA call \(var\/mean\): ecDNA-like, var\/mean 9\.00; D check: mixed/);
    const old = statusForFootprint({ amplicons: [amp({})] }, "1:1-100");
    expect(old.chipText).toBe("var/mean: not available (D: mixed)");
  });
});

describe("calls per clade (method clade_cv)", () => {
  const { statusForEvent: forEvent, statusLines: linesOf, cladeCvVerdict } = require("./ecdnaStatus");
  const doc = {
    method: "clade_cv",
    rule: "test rule",
    amplicons: [
      { id: "a", kind: "amplicon", label: "GENE1", chrom: "1", start: 100, end: 900, groups: [{ group: "P_B01", call: "EC" }, { group: "P_B02", call: "CI" }, { group: "P_B03", call: "not classified" }] },
      { id: "b", kind: "amplicon", label: "GENE2", chrom: "2", start: 100, end: 900, groups: [{ group: "P_B01", call: "not classified" }] },
    ],
  };
  it("names both calls and carries the rule of the file", () => {
    const s = forEvent(doc, { vartype: "DM", Genome_Location: "1:200-300" });
    expect(s.verdict).toBe("EC and CI");
    expect(s.rule).toBe("test rule");
    expect(linesOf(s)[1]).toContain("EC in 1, CI in 1, not classified in 1 clades");
  });
  it("says not classified when no clade has a call", () => {
    expect(forEvent(doc, { vartype: "DM", Genome_Location: "2:200-300" }).chipText).toBe("EC/CI: not classified");
    expect(cladeCvVerdict([])).toBe("not classified");
  });
});
