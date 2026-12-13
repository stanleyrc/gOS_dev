import { cohortKeyOrder, cohortSummaryFor, dedupeDefault, onePerPatientOn, onePerPatientRecords } from "./cohortOnePerPatient";

// synthetic manifest: patient P1 has two graph versions (both flagged canonical), P2 one report
const patient = (pair, extra = {}) => ({ pair, entry_type: "patient", patient_id: pair, data_type: ["sc_dna_pta"], ...extra });
const cell = (pair, report) => ({ pair, entry_type: "cell", patient_id: report });
const records = [
  patient("P1_v1", { patient: "P1", canonical: true }),
  cell("c1", "P1_v1"),
  cell("c2", "P1_v1"),
  patient("P1_v1_alt", { patient: "P1", canonical: true }),
  cell("c1b", "P1_v1_alt"),
  cell("c2b", "P1_v1_alt"),
  patient("P2_v3", { patient: "P2", canonical: true }),
  cell("d1", "P2_v3"),
  { pair: "bulk1" },
];

describe("onePerPatientRecords", () => {
  it("keeps the canonical report of each patient and only its cells", () => {
    const { records: out, folded } = onePerPatientRecords(records, true);
    expect(out.map((r) => r.pair)).toEqual(["P1_v1", "c1", "c2", "P2_v3", "d1", "bulk1"]);
    expect(folded).toEqual([{ patient: "P1", canonical: "P1_v1", hidden: ["P1_v1_alt"] }]);
    // the original records, not copies carrying _versions
    expect(out[0]).toBe(records[0]);
  });

  it("follows an explicit canonical flag over the shorter name", () => {
    const flagged = records.map((r) => (r.pair === "P1_v1" ? { ...r, canonical: false } : r));
    const { records: out, folded } = onePerPatientRecords(flagged, true);
    expect(out.filter((r) => r.entry_type === "patient").map((r) => r.pair)).toEqual(["P1_v1_alt", "P2_v3"]);
    expect(out.filter((r) => r.entry_type === "cell").map((r) => r.pair)).toEqual(["c1b", "c2b", "d1"]);
    expect(folded[0].hidden).toEqual(["P1_v1"]);
  });

  it("returns every version when off, and the same array when nothing folds", () => {
    expect(onePerPatientRecords(records, false).records).toBe(records);
    const single = records.filter((r) => !`${r.pair}`.includes("_alt") && r.patient_id !== "P1_v1_alt");
    expect(onePerPatientRecords(single, true).records).toBe(single);
  });
});

describe("dedupeDefault / onePerPatientOn", () => {
  it("is on for single-cell datasets unless scDefaults.homeDedupe says otherwise", () => {
    expect(dedupeDefault({}, records)).toBe(true);
    expect(dedupeDefault({ scDefaults: { homeDedupe: false } }, records)).toBe(false);
    expect(dedupeDefault({}, [{ pair: "bulk1" }])).toBe(false);
    expect(dedupeDefault({ scDefaults: { homeDedupe: true } }, [{ pair: "bulk1" }])).toBe(true);
  });

  it("an explicit switch / URL value wins over the default", () => {
    expect(onePerPatientOn({}, {}, records)).toBe(true);
    expect(onePerPatientOn({ dedupe: 0 }, {}, records)).toBe(false);
    expect(onePerPatientOn({ dedupe: "1" }, { scDefaults: { homeDedupe: false } }, records)).toBe(true);
  });
});

describe("cohort JSON keys vs the shown report", () => {
  // shown: P1's alternative graph version (canonical) and P2's only report; cohort files keyed by P1's base report
  const summaries = [
    { caseReportId: "P1_v1_alt", record: { patient: "P1" } },
    { caseReportId: "P2_v3", record: { patient: "P2" } },
  ];
  it("resolves a base-report or patient-name key to the shown report of that patient", () => {
    expect(cohortSummaryFor(summaries, "P1_v1").caseReportId).toBe("P1_v1_alt");
    expect(cohortSummaryFor(summaries, "P1").caseReportId).toBe("P1_v1_alt");
    expect(cohortSummaryFor(summaries, "P2_v3").caseReportId).toBe("P2_v3");
    expect(cohortSummaryFor(summaries, "P9_x")).toBeNull();
  });
  it("orders file keys by the shown reports, unclaimed keys last", () => {
    expect(cohortKeyOrder(summaries, ["P9_x", "P2_v3", "P1_v1"])).toEqual(["P1_v1", "P2_v3", "P9_x"]);
  });
  it("with every version shown, the exact report keeps its key", () => {
    const both = [{ caseReportId: "P1_v1", record: { patient: "P1" } }, ...summaries];
    expect(cohortSummaryFor(both, "P1_v1").caseReportId).toBe("P1_v1");
    expect(cohortKeyOrder(both, ["P1_v1", "P2_v3"])).toEqual(["P1_v1", "P2_v3"]);
  });
});
