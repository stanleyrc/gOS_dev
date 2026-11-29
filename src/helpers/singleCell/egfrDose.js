// EGFR dose within clades (cohort "CN vs expression" view): per-cell EGFR copies against residual RNA of one readout,
// one fit line per clade. Data: <egfrDosePath or dataPath/_cohort/egfr_dose/><patient>.json (format gos-sc-egfr-dose-rna/1,
// written by srctools fe1_gos_staging.py). d3-free so jest can test it.

export const DOSE_MEASURES = {
  graph_tx: "Graph copies (promoter and 3' end; the paper's dose)",
  rd100: "Read depth (100 kb bins)",
  walk: "Curated walk copies",
  amp_gos: "gOS amplicon copies",
};
export const DOSE_READOUTS = ["SOX4", "FABP7", "NPC-like"];

export const log2p1 = (v) => Math.log2(1 + Math.max(0, v));

/** Folder of the dose files: the dataset's egfrDosePath (preview / staged), else <dataPath>_cohort/egfr_dose/. */
export function egfrDoseBase(dataset) {
  if (!dataset) return null;
  if (dataset.egfrDosePath) return `${dataset.egfrDosePath}`.replace(/\/?$/, "/");
  return `${dataset.dataPath}_cohort/egfr_dose/`;
}

/** Points of one patient file: x = log2(1 + copies), y = residual (or raw) readout; carriers only by default. */
export function doseRows(json, { measure = "graph_tx", readout = "SOX4", carriersOnly = true, residual = true } = {}) {
  if (!json?.cells) return [];
  const yKey = `${residual ? "resid" : "rna"}_${readout}`;
  return json.cells
    .filter((c) => (!carriersOnly || c.carrier) && Number.isFinite(c[measure]) && Number.isFinite(c[yKey]))
    .map((c) => ({ cell: c.cell, clade: c.clade, copies: c[measure], x: log2p1(c[measure]), y: c[yKey] }));
}

/** Least-squares line of y on x; null below 5 points or with constant x. */
export function olsLine(points) {
  const n = points.length;
  if (n < 5) return null;
  let mx = 0;
  let my = 0;
  points.forEach((p) => {
    mx += p.x;
    my += p.y;
  });
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  points.forEach((p) => {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  });
  if (!(sxx > 1e-12)) return null;
  const slope = sxy / sxx;
  let x0 = Infinity;
  let x1 = -Infinity;
  points.forEach((p) => {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
  });
  return { n, slope, intercept: my - slope * mx, x0, x1 };
}

/** One fit per clade (clades with >= 5 points and varying copies) plus the pooled within-clade slope (x and y centred per clade). */
export function cladeFits(rows) {
  const by = new Map();
  rows.forEach((r) => {
    if (!by.has(r.clade)) by.set(r.clade, []);
    by.get(r.clade).push(r);
  });
  const fits = [];
  const centred = [];
  [...by.entries()].forEach(([clade, pts]) => {
    const f = olsLine(pts);
    if (!f) return;
    fits.push({ clade, ...f });
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    pts.forEach((p) => centred.push({ x: p.x - mx, y: p.y - my }));
  });
  const within = olsLine(centred);
  return { fits: fits.sort((a, b) => `${a.clade}`.localeCompare(`${b.clade}`, undefined, { numeric: true })), within: within ? within.slope : NaN };
}

/** The paper-model (6b) slope for a measure and readout from the file's fits table. */
export function modelFit(json, measure, readout) {
  return (json?.fits_6b_model || []).find((f) => f.measure === measure && f.readout === readout) || null;
}
