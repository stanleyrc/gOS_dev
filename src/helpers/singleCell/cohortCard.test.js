import { cohortCardRecords, cohortCardReports, isCohortCard, isCohortCardRecord, pinCohortCards, withoutCohortCards } from "./cohortCard";
import { cohortSummaries } from "./cellFiles";

const records = [
  { pair: "P1", entry_type: "patient", patient_id: "P1" },
  { pair: "S1", entry_type: "cell", patient_id: "P1" },
  { pair: "S2", entry_type: "cell", patient_id: "P1" },
  { pair: "P2", entry_type: "patient", patient_id: "P2" },
  { pair: "S3", entry_type: "cell", patient_id: "P2" },
  { pair: "CARD", entry_type: "patient", patient_id: "CARD" },
  { pair: "COH_S1", entry_type: "cell", patient_id: "CARD", sample_report: "S1" },
  { pair: "COH_S2", entry_type: "cell", patient_id: "CARD", sample_report: "S2" },
  { pair: "COH_S3", entry_type: "cell", patient_id: "CARD", sample_report: "S3" },
  { pair: "BULK1" },
];
const withCard = { id: "d", scDefaults: { cohortCardReports: ["CARD"] } };

describe("cohort cards", () => {
  it("reads the card list only from scDefaults.cohortCardReports", () => {
    expect([...cohortCardReports(withCard)]).toEqual(["CARD"]);
    expect(cohortCardReports({ scDefaults: { cohortCardReports: "CARD" } }).size).toBe(0);
    expect(cohortCardReports(null).size).toBe(0);
    expect(isCohortCard(withCard, "CARD")).toBe(true);
    expect(isCohortCard(withCard, "P1")).toBe(false);
    expect(isCohortCard({ id: "gbm" }, "CARD")).toBe(false);
  });

  it("leaves datasets without a card unchanged", () => {
    expect(withoutCohortCards(records, { id: "gbm" })).toBe(records);
    expect(withoutCohortCards(records, { scDefaults: { fitRows: true } })).toBe(records);
  });

  it("drops the card and its mirror rows so each sample appears once", () => {
    const kept = withoutCohortCards(records, withCard);
    expect(kept.map((r) => r.pair)).toEqual(["P1", "S1", "S2", "P2", "S3", "BULK1"]);
    const summaries = cohortSummaries(kept);
    expect(summaries.map((s) => s.caseReportId)).toEqual(["P1", "P2"]);
    expect(summaries.reduce((n, s) => n + s.nCells, 0)).toBe(3);
  });
});

describe("pinning cohort cards in the list", () => {
  const list = [records[0], records[3], records[5], { pair: "BULK1" }];
  it("moves card patient records first and keeps the rest in order", () => {
    expect(pinCohortCards(list, withCard).map((r) => r.pair)).toEqual(["CARD", "P1", "P2", "BULK1"]);
  });
  it("orders several cards by scDefaults order", () => {
    const two = { scDefaults: { cohortCardReports: ["P2", "CARD"] } };
    expect(pinCohortCards(list, two).map((r) => r.pair)).toEqual(["P2", "CARD", "P1", "BULK1"]);
  });
  it("returns the same array without cards or without a matching record", () => {
    expect(pinCohortCards(list, { id: "x" })).toBe(list);
    expect(pinCohortCards([records[0]], withCard)).toEqual([records[0]]);
    expect(pinCohortCards(undefined, withCard)).toEqual([]);
  });
  it("finds card records and flags them", () => {
    expect(cohortCardRecords(records, withCard).map((r) => r.pair)).toEqual(["CARD"]);
    expect(cohortCardRecords(records, {})).toEqual([]);
    expect(isCohortCardRecord(records[5], withCard)).toBe(true);
    expect(isCohortCardRecord(records[6], withCard)).toBe(false);
    expect(isCohortCardRecord(records[5], {})).toBe(false);
  });
});
