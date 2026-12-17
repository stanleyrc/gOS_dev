import { cardTmb, cardVignette, cloneList, keyDrivers, parseClones, treeSource, tumourClones } from "./patientCard";

test("parseClones and tumourClones", () => {
  const c = parseClones("Single-cell WGS patient\nCells: 9\nClones: Clone 1 (4 cells), Clone 2 (3 cells), Normal (1 cells), Unassigned (1 cells)\nTree: included");
  expect(c).toHaveLength(4);
  expect(tumourClones(c).map((x) => x.name)).toEqual(["Clone 1", "Clone 2"]);
  expect(parseClones("nothing")).toEqual([]);
});

test("parseClones reads the paper-clade summary header, not just the old 'Clones:' one", () => {
  // the exporter's header changed; the card read every patient as having no clone while the record carried 13
  const s = "Single-cell WGS patient\nCells: 175\nClones (paper clades, flat rule, TBE >= 0.8; 2026-12-07): BWH69_B01 (50 cells), BWH69_B02 (24 cells), Normal (14 cells)\nTree: included";
  const c = parseClones(s);
  expect(c).toHaveLength(3);
  expect(tumourClones(c).map((x) => x.name)).toEqual(["BWH69_B01", "BWH69_B02"]);
  expect(tumourClones(c).map((x) => x.n)).toEqual([50, 24]);
});

test("cloneList prefers the structured clones array and falls back to the summary", () => {
  const rec = {
    summary: "Clones (paper clades, flat rule, TBE >= 0.8; 2026-12-07): MGH303_B01 (EC1) (84 cells)",
    clones: [
      { clone_id: "MGH303_B01", color: "#90B422", cells: 84 },
      { clone_id: "MGH303_B02", color: "#1f77b4", cells: 12 },
      { clone_id: "Normal", color: "#999999", cells: 18 },
    ],
  };
  expect(cloneList(rec).map((x) => x.name)).toEqual(["MGH303_B01", "MGH303_B02", "Normal"]);
  expect(tumourClones(cloneList(rec))).toHaveLength(2);
  // a clone label carrying its own parentheses survives the structured path, which the summary parse mangles
  expect(cloneList(rec)[0].n).toBe(84);
  // no structured field -> summary
  expect(cloneList({ summary: "Clones: A (3 cells)" }).map((x) => x.name)).toEqual(["A"]);
  expect(cloneList({})).toEqual([]);
});

test("treeSource", () => {
  expect(treeSource({ tumor_details: "Old tree (P_tree.nwk); no SNVs yet. Will be replaced." })).toMatchObject({ kind: "older", file: "P_tree.nwk", noSnvs: true });
  expect(treeSource({ summary: "Clones: A (1 cells)\nTree: included" }).kind).toBe("current");
  expect(treeSource({}).kind).toBe("none");
});

test("keyDrivers keeps tier 1, strongest first, one per label", () => {
  const ev = [
    { gene: "A", Tier: 1, cell_fraction: 0.2, Variant: "x" },
    { gene: "B", Tier: 2, cell_fraction: 0.9 },
    { gene: "A", Tier: 1, cell_fraction: 0.1 },
    { gene: "C", Tier: 1, cell_fraction: 0.5 },
  ];
  expect(keyDrivers(ev).map((e) => e.label)).toEqual(["C", "A"]);
});

test("cardTmb and cardVignette", () => {
  const tmb = { patients: [{ patient: "P", noisy: true, patient_summary: { cell_tmb_corrected: { median: 0.3 } } }] };
  expect(cardTmb(tmb, "P")).toEqual({ value: 0.3, noisy: true });
  expect(cardTmb(tmb, "Q")).toBeNull();
  const v = { patients: [{ patient: "P", n_cells: 10, n_tumor: 8, n_normal: 2, n_rna_linked: 5, findings: [{ short: "S", text: "T" }] }] };
  expect(cardVignette(v, "P")).toMatchObject({ nTumor: 8, nRna: 5, headline: { short: "S" } });
  expect(cardVignette(v, "Q")).toBeNull();
  expect(cardVignette({ patients: { P: v.patients[0] } }, "P").nRna).toBe(5);
});

test("keyDrivers shows a TERT promoter rearrangement once, as TERT promoter SV, with its event", () => {
  const sv = (g) => ({ gene: g, fusion_genes: g, vartype: "fusion", type: "Fusion", Tier: "1", tert_promoter_sv: true, cell_fraction: "0.97" });
  const out = keyDrivers([sv("GENEA::TERT"), sv("GENEB::TERT"), { gene: "EGFR", vartype: "AMP", type: "SCNA", Tier: "1", cell_fraction: "0.5" }]);
  expect(out.map((d) => `${d.label} ${d.cls}`)).toEqual(["TERT promoter SV", "EGFR amp"]);
  expect(out[0].event.fusion_genes).toBe("GENEA::TERT");
});
