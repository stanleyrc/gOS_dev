import {
  applyIgvFilter,
  baseAt,
  cigarString,
  computeCoverage,
  groupReads,
  packReads,
  parseLocus,
  passesDefaultFilters,
  prepareReads,
  readMismatches,
  readPopupRows,
  readSegments,
  sortByBase,
  splitAlignments,
} from "./readLayout";

// synthetic reads (decodeRecord shape); reference "AAAAACCCCCGGGGGTTTTT" starts at 0-based 100
const REF = "AAAAACCCCCGGGGGTTTTT";
const R0 = 100;
const cig = (s) => [...s.matchAll(/(\d+)([MIDNSHP=X])/g)].map((m) => ({ len: +m[1], op: m[2] }));
const refLen = (c) => c.filter((x) => "MDN=X".includes(x.op)).reduce((a, x) => a + x.len, 0);
const read = (name, start, cigar, seq, extra = {}) => {
  const c = cig(cigar);
  return { name, refId: 0, start, end: start + refLen(c), mapq: 60, flag: 0, strand: "+", cigar: c, seq, qual: null, mateRefId: -1, matePos: -1, tlen: 0, tags: {}, ...extra };
};

describe("readLayout", () => {
  it("walks the CIGAR into blocks, indels, skips and soft clips", () => {
    const s = readSegments(read("x", 103, "2S3M1I2M2D3M4N2M", "TTAACGCCGGGTT"));
    expect(s.clipLeft).toEqual({ len: 2, readStart: 0, seq: "TT", refStart: 101 });
    expect(s.blocks.map((b) => [b.refStart, b.readStart, b.len])).toEqual([[103, 2, 3], [106, 6, 2], [110, 8, 3], [117, 11, 2]]);
    expect(s.ins).toEqual([{ refPos: 106, readStart: 5, len: 1, seq: "G" }]);
    expect(s.dels).toEqual([{ refStart: 108, len: 2 }]);
    expect(s.gaps).toEqual([{ refStart: 113, len: 4 }]);
    expect(s.clipRight).toBeNull();
  });

  it("finds mismatches, including in soft clips", () => {
    const r = read("x", 102, "2S5M", "GGAAACC");
    const mm = readMismatches(r, REF, R0);
    // clip GG over ref AA at 100-101 -> both mismatched; M block AAACC over AAACC -> none
    expect(mm).toEqual([{ pos: 100, base: "G", qual: null, clipped: true }, { pos: 101, base: "G", qual: null, clipped: true }]);
    expect(readMismatches(r, REF, R0, { softClips: false })).toEqual([]);
    expect(readMismatches(read("y", 105, "3M", "CTC"), REF, R0)).toEqual([{ pos: 106, base: "T", qual: null, clipped: false }]);
  });

  it("reports the base, deletion or nothing at a position", () => {
    const r = read("x", 100, "3M2D3M", "AAACCC");
    expect(baseAt(r, 101)).toBe("A");
    expect(baseAt(r, 103)).toBe("del");
    expect(baseAt(r, 106)).toBe("C");
    expect(baseAt(r, 99)).toBeNull();
  });

  it("counts coverage and flags alt sites at the igv.js threshold", () => {
    const reads = prepareReads([read("a", 105, "5M", "CCTCC"), read("b", 105, "5M", "CCCCC"), read("c", 105, "5M", "CCTCC"), read("d", 104, "1M1D3M", "ACCC")]);
    const cov = computeCoverage(reads, REF, R0, 104, 110);
    const at107 = cov.find((c) => c.pos === 107);
    expect(at107).toMatchObject({ total: 4, C: 2, T: 2, refBase: "C", alt: true });
    expect(cov.find((c) => c.pos === 105)).toMatchObject({ total: 3, del: 1, alt: false });
  });

  it("sorts like igv.js BASE ASC: common alt first, then rarer alt, reference, uncovered", () => {
    const reads = prepareReads([
      read("ref", 105, "5M", "CCCCC"),
      read("alt1", 105, "5M", "CCTCC"),
      read("none", 110, "3M", "GGG"),
      read("alt2", 106, "4M", "CTCC"),
      read("rare", 107, "2M", "GC"),
    ]);
    expect(sortByBase(reads, 107, "C").map((r) => r.name)).toEqual(["alt1", "alt2", "rare", "ref", "none"]);
  });

  it("packs reads covering the sort site into their own top rows, the rest greedily", () => {
    const reads = prepareReads([read("s2", 101, "5M", "AAAAC"), read("s1", 100, "5M", "AAAAA"), read("far", 110, "3M", "GGG"), read("near", 112, "3M", "GGT")]);
    // covering reads keep the given (sorted) order: s2 above s1
    const rows = packReads(reads, { pos: 102 });
    expect(rows.map((r) => r.map((x) => x.name))).toEqual([["s2", "far"], ["s1", "near"]]);
    // without a sort site: start order
    expect(packReads(reads).map((r) => r.map((x) => x.name))[0]).toEqual(["s1", "far"]);
  });

  it("groups by tag and strand, (none) last", () => {
    const reads = [read("a", 100, "2M", "AA", { tags: { RG: "c2" } }), read("b", 100, "2M", "AA", { tags: {} }), read("c", 100, "2M", "AA", { tags: { RG: "c10" } })];
    expect(groupReads(reads, "tag:RG").map((g) => g.key)).toEqual(["c2", "c10", "(none)"]);
    expect(groupReads(reads, null)).toHaveLength(1);
  });

  it("parses split alignments and popup rows", () => {
    const r = read("q", 100, "5M5S", "AAAAAGGGGG", { tags: { SA: "chr12,57000000,-,5S5M,60,0;", RG: "cellA", NM: 0 } });
    expect(splitAlignments(r)).toEqual([{ chr: "chr12", pos: 57000000, strand: "-", cigar: "5S5M", mapq: 60, nm: 0 }]);
    const rows = readPopupRows(prepareReads([r])[0], { refName: () => "chr7", pos: 102 });
    expect(rows.find((x) => x[0] === "Split to")[1]).toContain("chr12:57,000,000");
    expect(rows.find((x) => x[0] === "Base here")[1]).toBe("A at 103");
    expect(cigarString(r)).toBe("5M5S");
  });

  it("parses loci and applies igv.js-style filters", () => {
    expect(parseLocus("chr7:55,019,017-55,019,317")).toEqual({ chr: "chr7", start: 55019017, end: 55019317 });
    expect(parseLocus("nonsense")).toBeNull();
    const reads = [read("a", 100, "2M", "AA", { tags: { RG: "x" } }), read("b", 100, "2M", "AA", { tags: { RG: "y" } })];
    expect(applyIgvFilter(reads, (al) => al.tags().RG === "y").map((r) => r.name)).toEqual(["b"]);
  });
  it("drops secondary, QC-fail and duplicate reads by default", () => {
    expect([0, 16, 256, 512, 1024, 2048].map((flag) => passesDefaultFilters({ flag }))).toEqual([true, true, false, false, false, true]);
  });
});
