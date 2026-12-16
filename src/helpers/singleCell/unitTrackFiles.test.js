import { UNIT_TRACK_FILES as F, allelicGapNote, allelicModeLabel, allelicTrack, domainsSpan, sliceCoverage, unitAllelicModes, unitHetModes, unitTrackUnavailable } from "./unitTrackFiles";

describe("unitTrackUnavailable", () => {
  const group = { graph: "g1", coverage: "g1/coverage.arrow" };
  it("disables allelic / het SNPs / SNVs with reasons when the files are missing", () => {
    const u = unitTrackUnavailable({ [F.allelic]: false, [F.allelicHetblock]: false, [F.hetsnps]: false, [F.hetblocks]: false, [F.mutations]: false }, group);
    expect(u.total).toBeUndefined();
    expect(u.coverage).toBeUndefined();
    expect(u.allelic).toMatch(/allelic\.json/);
    expect(u.hetsnps).toMatch(/hetsnps\.arrow/);
    expect(u.mutations).toMatch(/mutations\.json/);
  });
  it("enables the options whose files exist (SW620-like folder)", () => {
    const u = unitTrackUnavailable({ [F.allelic]: true, [F.hetsnps]: true, [F.hetblocks]: false, [F.mutations]: false }, group);
    expect(u.allelic).toBeUndefined();
    expect(u.hetsnps).toBeUndefined();
    expect(u.mutations).toBeDefined();
  });
  it("says it is checking while probes are pending, and covers groups without coverage", () => {
    const u = unitTrackUnavailable({}, { graph: "g1" });
    expect(u.allelic).toMatch(/checking/);
    expect(u.coverage).toMatch(/coverage/);
  });
  it("het blocks alone enable het SNPs", () => {
    expect(unitTrackUnavailable({ [F.hetsnps]: false, [F.hetblocks]: true }, group).hetsnps).toBeUndefined();
    expect(unitHetModes({ [F.hetsnps]: false, [F.hetblocks]: true })).toEqual(["blocks"]);
    expect(unitHetModes({ [F.hetsnps]: true, [F.hetblocks]: true })).toEqual(["snps", "blocks"]);
    expect(unitHetModes({})).toEqual(["snps"]);
  });
});

describe("domainsSpan / sliceCoverage", () => {
  it("sums window widths", () => {
    expect(domainsSpan([[0, 10], [100, 150]])).toBe(60);
    expect(domainsSpan(null)).toBe(Infinity);
  });
  it("keeps only bins in the padded windows, as CN-scale scatter data", () => {
    const x = Float64Array.from([1, 50, 100, 150, 200, 1000]);
    const y = Float32Array.from([2, 3, 4, 5, 6, 7]);
    const color = Float32Array.from([1, 1, 1, 1, 1, 2]);
    const d = sliceCoverage({ x, y, color }, [[100, 200]], 0.25);
    expect(d.dataPointsX).toEqual([100, 150, 200]);
    expect(d.dataPointsY1).toEqual([4, 5, 6]);
    expect(d.hasFit).toBe(true);
    expect(d.dataPointsXHigh.length).toBe(3);
    const wide = sliceCoverage({ x, y, color }, [[100, 200]], 0.5);
    expect(wide.dataPointsX).toEqual([50, 100, 150, 200]);
  });
});

describe("allelic CN versions (brief 114)", () => {
  const group = { graph: "pb1", coverage: true };
  it("offers beta-binomial and het-block JaBbA when both files exist, beta-binomial first", () => {
    expect(unitAllelicModes({ [F.allelic]: true, [F.allelicHetblock]: true })).toEqual(["bb", "hetblock"]);
    expect(unitAllelicModes({ [F.allelic]: false, [F.allelicHetblock]: true })).toEqual(["hetblock"]);
    expect(unitAllelicModes({ [F.allelic]: true, [F.allelicHetblock]: false })).toEqual(["bb"]);
    expect(unitAllelicModes({})).toEqual(["bb"]);
  });
  it("maps a mode to the file-backed track key", () => {
    expect(allelicTrack("bb")).toBe("allelic");
    expect(allelicTrack("hetblock")).toBe("allelic_hetblock");
  });
  it("keeps Allelic CN available when only the het-block file exists", () => {
    expect(unitTrackUnavailable({ [F.allelic]: false, [F.allelicHetblock]: true }, group).allelic).toBeUndefined();
    expect(unitTrackUnavailable({ [F.allelic]: false, [F.allelicHetblock]: false }, group).allelic).toMatch(/allelic_hetblock\.json/);
    expect(unitTrackUnavailable({ [F.allelic]: false }, group).allelic).toMatch(/checking/);
  });
});

describe("allelic CN version labels from the version's metadata (brief 151)", () => {
  const iv = (metadata) => ({ intervals: [{ chromosome: "1", metadata }] });
  it("falls back to the fixed labels without metadata", () => {
    expect(allelicModeLabel("bb", null)).toEqual({ label: "beta-binomial", title: null });
    expect(allelicModeLabel("hetblock", undefined).label).toBe("allelic (het-block JaBbA)");
    expect(allelicModeLabel("hetblock", iv({ cn: 2 })).label).toBe("allelic (het-block JaBbA)");
    expect(allelicModeLabel("bb", iv({ minor_frac: 0.3 })).label).toBe("beta-binomial");
  });
  it("keeps the fixed label for optimal solves", () => {
    expect(allelicModeLabel("hetblock", iv({ mip_gap: 0.0001, cplex_status: "101" })).label).toBe("allelic (het-block JaBbA)");
    expect(allelicModeLabel("hetblock", iv({ mip_gap: 0.0001, cplex_status: "101,102" })).label).toBe("allelic (het-block JaBbA)");
  });
  it("adds the gap for a time-limited (not proven optimal) solve, with the file's own label as tooltip", () => {
    const r = allelicModeLabel("hetblock", iv({ mip_gap: 0.0250303, cplex_status: "107", label: "het-block, not proven optimal (gap 2.5%, CPLEX status 107)" }));
    expect(r.label).toBe("allelic (het-block JaBbA) · gap 2.5%, not proven optimal");
    expect(r.title).toMatch(/CPLEX status 107/);
    expect(allelicModeLabel("hetblock", iv({ mip_gap: 0.059, cplex_status: "101,107" })).label).toMatch(/gap 5\.9%/);
  });
  it("an explicit version_label wins", () => {
    expect(allelicModeLabel("hetblock", { version_label: "custom", intervals: [] }).label).toBe("custom");
    expect(allelicModeLabel("hetblock", { settings: { version_label: "s" }, intervals: [] }).label).toBe("s");
  });
});

describe("allelicGapNote (track browser sub-row label, brief 151)", () => {
  it("is null without solver metadata or for optimal solves", () => {
    expect(allelicGapNote(null)).toBeNull();
    expect(allelicGapNote({ intervals: [{ metadata: { cn: 1 } }] })).toBeNull();
    expect(allelicGapNote({ intervals: [{ metadata: { mip_gap: 0, cplex_status: "101" } }] })).toBeNull();
  });
  it("gives the gap of a not proven optimal solve", () => {
    expect(allelicGapNote({ intervals: [{ metadata: { mip_gap: 0.0198, cplex_status: "107" } }] }).note).toBe("gap 2.0%, not proven optimal");
  });
});
