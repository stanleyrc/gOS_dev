import { cohortScope } from "./cellFiles";

// synthetic summaries only
const S = (id, patient, nCells, canonical) => ({ caseReportId: id, nCells, record: { pair: id, patient, canonical } });

describe("cohortScope", () => {
  it("counts unique patients and cells of one report each (canonical first)", () => {
    const sc = cohortScope([S("PT1", "PT1", 100), S("PT1_v2", "PT1", 120, true), S("PT1_v3", "PT1", 300), S("PT2_a", "PT2", 50), S("PT2", "PT2", 40), S("PT3_x", "PT3", 7), S("PT3_y", "PT3", 9)]);
    expect(sc.patients).toBe(3);
    expect(sc.reports).toBe(7);
    expect(sc.perPatient.map((r) => r.caseReportId)).toEqual(["PT1_v2", "PT2", "PT3_y"]);
    expect(sc.cells).toBe(120 + 40 + 9);
    expect(sc.perPatient[0].canonical).toBe(true);
  });
  it("falls back to the report id when the record has no patient", () => {
    const sc = cohortScope([{ caseReportId: "A", nCells: 3, record: {} }, { caseReportId: "B", nCells: 4, record: {} }]);
    expect(sc).toMatchObject({ patients: 2, cells: 7, reports: 2 });
    expect(cohortScope([])).toMatchObject({ patients: 0, cells: 0, reports: 0 });
  });
});
