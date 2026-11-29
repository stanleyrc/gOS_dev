import { cladeFits, doseRows, egfrDoseBase, log2p1, modelFit, olsLine } from "./egfrDose";

// synthetic file: two clades, y falls 0.5 per doubling inside each clade, clade offsets differ
const cells = [];
[["clade 1", 0], ["clade 2", 2]].forEach(([clade, off]) => {
  [8, 16, 32, 64, 128, 256].forEach((cn, i) => {
    cells.push({ cell: `${clade}-${i}`, clade, carrier: true, graph_tx: cn, rd100: cn * 1.1, resid_SOX4: off - 0.5 * Math.log2(1 + cn), rna_SOX4: 1 });
  });
});
cells.push({ cell: "nc", clade: "clade 1", carrier: false, graph_tx: 2, resid_SOX4: 9, rna_SOX4: 9 });
const json = { format: "gos-sc-egfr-dose-rna/1", cells, fits_6b_model: [{ measure: "graph_tx", readout: "SOX4", beta: -0.4, p: 0.001, n: 12 }] };

describe("egfrDose", () => {
  it("keeps carriers by default and uses log2(1 + copies)", () => {
    const r = doseRows(json);
    expect(r).toHaveLength(12);
    expect(r[0].x).toBeCloseTo(log2p1(8));
    expect(doseRows(json, { carriersOnly: false })).toHaveLength(13);
  });
  it("fits one line per clade and the pooled within-clade slope", () => {
    const { fits, within } = cladeFits(doseRows(json));
    expect(fits.map((f) => f.clade)).toEqual(["clade 1", "clade 2"]);
    fits.forEach((f) => expect(f.slope).toBeCloseTo(-0.5));
    expect(within).toBeCloseTo(-0.5);
  });
  it("returns null lines for too few points and finds the model fit", () => {
    expect(olsLine([{ x: 1, y: 1 }])).toBeNull();
    expect(modelFit(json, "graph_tx", "SOX4").beta).toBe(-0.4);
    expect(modelFit(json, "walk", "SOX4")).toBeNull();
  });
  it("reads the dose folder from the dataset", () => {
    expect(egfrDoseBase({ dataPath: "https://x/data/" })).toBe("https://x/data/_cohort/egfr_dose/");
    expect(egfrDoseBase({ dataPath: "https://x/data/", egfrDosePath: "https://y/stage" })).toBe("https://y/stage/");
  });
});
