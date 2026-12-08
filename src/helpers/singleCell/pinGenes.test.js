import { domainAround, genePrefixMatch, geneSelectOptions, pinnedGeneMids, placeInDomains, placeToLocus } from "./pinGenes";

const chromoBins = {
  1: { startPoint: 1, endPoint: 1000, startPlace: 1, endPlace: 1000 },
  8: { startPoint: 1, endPoint: 500, startPlace: 1001, endPlace: 1500 },
};

describe("pinGenes", () => {
  it("maps gene options to label/value pairs and tolerates missing lists", () => {
    expect(geneSelectOptions([{ label: "EGFR", value: 1 }, { label: "PTEN", value: 2 }, null, { value: 3 }])).toEqual([
      { value: "EGFR", label: "EGFR" },
      { value: "PTEN", label: "PTEN" },
    ]);
    expect(geneSelectOptions(undefined)).toEqual([]);
  });
  it("matches by case-insensitive prefix", () => {
    expect(genePrefixMatch("eg", { value: "EGFR" })).toBe(true);
    expect(genePrefixMatch("fr", { value: "EGFR" })).toBe(false);
    expect(genePrefixMatch("", { value: "EGFR" })).toBe(true);
    expect(genePrefixMatch("x", {})).toBe(false);
  });
  it("finds pinned gene midpoints and whether they are in view (brief 107)", () => {
    const mids = pinnedGeneMids(["MYC", "NOPE"], [{ label: "WT1", value: 0 }, { label: "MYC", value: 1 }], [10, 1100], [20, 1200]);
    expect(mids).toEqual([{ gene: "MYC", mid: 1150 }, { gene: "NOPE", mid: null }]);
    expect(placeInDomains(1150, [[1, 600]])).toBe(false);
    expect(placeInDomains(1150, [[1, 600], [1001, 1500]])).toBe(true);
    expect(placeInDomains(null, [[1, 600]])).toBe(false);
  });
  it("names the locus and builds a window around it, clipped to the chromosome", () => {
    expect(placeToLocus(1150, chromoBins)).toBe("8:0.00 Mb");
    expect(placeToLocus(5000, chromoBins)).toBe("position unknown");
    expect(domainAround(1150, chromoBins, 100)).toEqual([1050, 1250]);
    expect(domainAround(1450, chromoBins, 100)).toEqual([1350, 1500]);
    expect(domainAround(9999, chromoBins)).toBe(null);
  });
});
