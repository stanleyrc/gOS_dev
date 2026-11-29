import { binOf, boxStats, cnBins, binOfCn, intCnBins, cnExpressionStats, cnFor, locusCn, normalQuantile, normalUpper, onePerPatient, scaleExpression, stouffer } from "./cnExpression";

const row = (segs) => ({
  binIndex: { gStart: Float64Array.from(segs.map((s) => s[0])), gEnd: Float64Array.from(segs.map((s) => s[1])) },
  values: Float32Array.from(segs.map((s) => s[2])),
});

describe("locusCn", () => {
  it("averages segment CN over the locus by overlap width", () => {
    const r = row([[0, 100, 2], [100, 150, 40], [150, 400, 100]]);
    expect(locusCn(r, 120, 170)).toBeCloseTo((30 * 40 + 20 * 100) / 50);
    expect(locusCn(r, 500, 600)).toBeNull();
  });
  it("finds the locus when the bins are not in genome order (complex.json chromosome text order)", () => {
    // chr1 [0,100), chr10 [900,1000), chr2 [100,300), chr7 [600,700): text order, not position order
    const segs = [[0, 100, 2], [900, 1000, 3], [100, 300, 2], [600, 700, 50]];
    const r = row(segs);
    expect(locusCn(r, 620, 680)).toBeCloseTo(50);
    const sorted = Int32Array.from([0, 2, 3, 1]);
    expect(locusCn({ ...r, binIndex: { ...r.binIndex, sorted } }, 150, 250)).toBeCloseTo(2);
    expect(locusCn({ ...r, binIndex: { ...r.binIndex, sorted } }, 950, 960)).toBeCloseTo(3);
  });
});

describe("onePerPatient", () => {
  it("keeps the canonical report when a patient is listed twice", () => {
    const s = [
      { caseReportId: "P1_a", record: { patient: "P1" } },
      { caseReportId: "P1_b", record: { patient: "P1", canonical: true } },
      { caseReportId: "P2", record: { patient: "P2", canonical: true } },
      { caseReportId: "X", record: {} },
    ];
    expect(onePerPatient(s).map((x) => x.caseReportId)).toEqual(["P1_b", "P2", "X"]);
  });
});

describe("cnBins / binOf", () => {
  it("bins 1-20 ... 181-200, 200+", () => {
    const bins = cnBins();
    expect(bins).toHaveLength(11);
    expect(bins[0].label).toBe("1–20");
    expect(bins[10].label).toBe("200+");
    expect(binOf(bins, 0)).toBe(0);
    expect(binOf(bins, 20)).toBe(0);
    expect(binOf(bins, 20.5)).toBe(1);
    expect(binOf(bins, 250)).toBe(10);
  });
});

describe("normal helpers", () => {
  it("inverts the upper tail", () => {
    expect(normalUpper(1.959964)).toBeCloseTo(0.025, 4);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 4);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 6);
  });
});

describe("stouffer", () => {
  it("combines same-direction tests into a smaller p and n-weights rho", () => {
    const s = stouffer([{ rho: -0.3, p: 0.01, n: 100 }, { rho: -0.2, p: 0.05, n: 100 }]);
    expect(s.z).toBeLessThan(0);
    expect(s.p).toBeLessThan(0.01);
    expect(s.rho).toBeCloseTo(-0.25);
    expect(s.n).toBe(200);
  });
});

describe("cnExpressionStats", () => {
  it("gives per-patient, pooled and combined tests", () => {
    const recs = [];
    ["A", "B"].forEach((p) => {
      for (let i = 0; i < 20; i += 1) recs.push({ patient: p, cn: i, expr: { G: -i + (i % 3) * 0.1 } });
    });
    const s = cnExpressionStats(recs, ["G"], ["A", "B"]);
    expect(s.perPatient.A.G.rho).toBeLessThan(-0.9);
    expect(s.pooled.G.n).toBe(40);
    expect(s.combined.G.p).toBeLessThan(1e-6);
  });
});

describe("scaleExpression / boxStats", () => {
  it("min-max scales and summarises", () => {
    const s = scaleExpression([{ expr: { G: 1 } }, { expr: { G: 3 } }, { expr: { G: 2 } }], ["G"]);
    expect(s.map((r) => r.scaled.G)).toEqual([0, 1, 0.5]);
    const b = boxStats([1, 2, 3, 4, 100]);
    expect(b.median).toBe(3);
    expect(b.whiskerHi).toBe(4);
  });
});

describe("cnExpressionStats with per-gene CN (all-genes source)", () => {
  it("uses cnBy[gene] for that gene and r.cn for the rest", () => {
    const recs = Array.from({ length: 12 }, (_, i) => ({ patient: "P", cn: 12 - i, cnBy: { A: i + 1 }, expr: { A: i, B: i } }));
    expect(cnFor(recs[0], "A")).toBe(1);
    expect(cnFor(recs[0], "B")).toBe(12);
    const st = cnExpressionStats(recs, ["A", "B"], ["P"]);
    expect(st.pooled.A.rho).toBeCloseTo(1);
    expect(st.pooled.B.rho).toBeCloseTo(-1);
  });
  it("skips cells whose own-locus CN is missing", () => {
    const recs = Array.from({ length: 12 }, (_, i) => ({ patient: "P", cn: i, cnBy: { A: i < 2 ? NaN : i }, expr: { A: i } }));
    expect(cnExpressionStats(recs, ["A"], ["P"]).pooled.A.n).toBe(10);
  });
});

describe("intCnBins", () => {
  it("bins ordinary-gene CN on the integer scale", () => {
    const b = intCnBins();
    expect(b.map((x) => x.label)).toEqual(["0", "1", "2", "3", "4", "5", "6–8", "9–15", "16–40", "41+"]);
    const at = (cn) => b[binOfCn(b, cn, true)].label;
    expect(at(0)).toBe("0");
    expect(at(1.6)).toBe("2");
    expect(at(2.4)).toBe("2");
    expect(at(6)).toBe("6–8");
    expect(at(9)).toBe("9–15");
    expect(at(40)).toBe("16–40");
    expect(at(41)).toBe("41+");
  });
});
