import { headerFieldAvailable, isMissingValue, shownHeaderFields } from "./headerSummaryFields";

// synthetic metadata only
const fields = ["tumor_median_coverage", "snv_count", "sv_count", "hrd.b1_2_score", "msisensor.label", "tmb", "fga"];

describe("headerSummaryFields", () => {
  it("recognizes missing values", () => {
    [null, undefined, "", " ", NaN, "NA", "N/A", "n/a", "NaN", "null"].forEach((v) => expect(isMissingValue(v)).toBe(true));
    [0, 0.2, "MSS", "12"].forEach((v) => expect(isMissingValue(v)).toBe(false));
  });
  it("keeps every field without the flag", () => {
    expect(shownHeaderFields(fields, {}, false)).toEqual(fields);
    expect(shownHeaderFields(fields, {})).toEqual(fields);
  });
  it("drops missing fields with the flag (nested paths, coverage from either side)", () => {
    const md = { normal_median_coverage: 30, snv_count: 0, sv_count: null, hrd: { b1_2_score: 0.4 }, msisensor: {}, tmb: "N/A" };
    expect(shownHeaderFields(fields, md, true)).toEqual(["tumor_median_coverage", "snv_count", "hrd.b1_2_score"]);
    expect(headerFieldAvailable({}, "tumor_median_coverage")).toBe(false);
    expect(shownHeaderFields(fields, {}, true)).toEqual([]);
  });
});
