import { compareValues, filterSampleRows, formatCell, tagColors } from "./sampleTable";

describe("sample table helpers", () => {
  const rows = [
    { sample: "S1", patient: "P1", group: "DM", purity: 0.9 },
    { sample: "S2", patient: "P2", group: "HSR", purity: null },
    { sample: "S3", patient: "P1", group: "DM", purity: 0.45 },
  ];
  it("filters on any column, case-insensitive", () => {
    expect(filterSampleRows(rows, "hsr").map((r) => r.sample)).toEqual(["S2"]);
    expect(filterSampleRows(rows, " p1 ").length).toBe(2);
    expect(filterSampleRows(rows, "").length).toBe(3);
  });
  it("sorts numbers numerically and empties last", () => {
    const sorted = [...rows].sort((a, b) => compareValues(a.purity, b.purity)).map((r) => r.sample);
    expect(sorted).toEqual(["S3", "S1", "S2"]);
    expect(compareValues("AML9", "AML10")).toBeLessThan(0);
  });
  it("gives each tag value a stable color", () => {
    const c = tagColors(rows, "group");
    expect(Object.keys(c)).toEqual(["DM", "HSR"]);
    expect(c.DM).not.toEqual(c.HSR);
  });
  it("formats numbers", () => {
    expect(formatCell(0.456)).toBe("0.46");
    expect(formatCell(3)).toBe("3");
    expect(formatCell(null)).toBe("");
  });
});

describe("pinPatientColumns", () => {
  const { pinPatientColumns } = require("./sampleTable");
  it("pins the patient column next to the pinned sample column", () => {
    const spec = [
      { key: "label", type: "report", fixed: "left" },
      { key: "timepoint", type: "tag" },
      { key: "patient", type: "patient" },
      { key: "purity", type: "number" },
    ];
    const out = pinPatientColumns(spec);
    expect(out.map((c) => c.key)).toEqual(["label", "patient", "timepoint", "purity"]);
    expect(out[1].fixed).toBe("left");
    expect(spec[2].fixed).toBeUndefined();
  });
  it("leaves tables without a patient column unchanged", () => {
    const spec = [{ key: "label", type: "report", fixed: "left" }];
    expect(pinPatientColumns(spec)).toBe(spec);
  });
});
