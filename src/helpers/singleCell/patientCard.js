// Data joins for the compact single-cell patient card on the home page (d3-free).
import { eventClass, eventLabel, isTertPromoterSv } from "./cohortStats";

const NON_CLONE = /^(normal|unassigned)$/i;

/**
 * Clones of a patient record, preferring the structured `clones` array the exporter writes
 * ([{ clone_id, color, cells }]) and falling back to the datafiles summary line.
 *
 * The summary header is not fixed: it was "Clones:" when the cards were written and is now
 * "Clones (paper clades, flat rule, TBE >= 0.8; 2026-12-07):". A parser anchored on the old header read
 * every patient as having no clone at all, which is why the cards said "none called" while the records
 * carried 9-40 paper clades each. The structured field is authoritative; the looser summary regex is kept
 * only for records exported before it existed.
 */
export function cloneList(record) {
  const arr = record?.clones;
  if (Array.isArray(arr) && arr.length) {
    return arr
      .map((c) => ({ name: `${c?.clone_id ?? c?.name ?? ""}`.trim(), n: Number(c?.cells ?? c?.n) || 0 }))
      .filter((c) => c.name);
  }
  return parseClones(record?.summary);
}

/** "Clones: A (12 cells)" or "Clones (paper clades, ...): A (12 cells)" (datafiles summary) -> [{ name, n }] */
export function parseClones(summary) {
  const m = `${summary || ""}`.match(/^Clones\b[^:\n]*:\s*(.+)$/m);
  if (!m) return [];
  return m[1]
    .split(/\),\s*/)
    .map((s) => s.replace(/\)$/, "").match(/^(.*?)\s*\((\d+)\s+cells?$/))
    .filter(Boolean)
    .map((x) => ({ name: x[1].trim(), n: Number(x[2]) }));
}

/** Tumour clones (Normal / Unassigned set aside). */
export const tumourClones = (clones) => (clones || []).filter((c) => !NON_CLONE.test(c.name));

/** Tree provenance from the datafiles record: { kind: "older" | "current" | "none", file, noSnvs, text } */
export function treeSource(record) {
  const det = `${record?.tumor_details || ""}`;
  const m = det.match(/^old tree\s*\(([^)]*)\)/i);
  if (m) return { kind: "older", file: m[1], noSnvs: /no snvs yet/i.test(det), text: det };
  if (/^Tree:\s*included/m.test(`${record?.summary || ""}`)) return { kind: "current", file: null, noSnvs: false, text: "" };
  return { kind: "none", file: null, noSnvs: false, text: det };
}

/** Top `n` tier-1 events by tumour-cell fraction, one per label: [{ label, cls, fraction }] */
export function keyDrivers(events, n = 3) {
  const seen = new Set();
  return (events || [])
    .filter((e) => Number(e.Tier ?? e.tier) === 1)
    .map((e) => ({ event: e, label: eventLabel(e), cls: isTertPromoterSv(e) ? "promoter SV" : eventClass(e), fraction: Number(e.cell_fraction) || 0 }))
    .filter((e) => e.label)
    .sort((a, b) => b.fraction - a.fraction)
    .filter((e) => (seen.has(`${e.label} ${e.cls}`) ? false : (seen.add(`${e.label} ${e.cls}`), true)))
    .slice(0, n);
}

/** Single-cell TMB for the card: median per-cell mutations per Mb (QC-corrected), null when absent. */
export function cardTmb(tmbDoc, patient) {
  const p = (tmbDoc?.patients || []).find((x) => x.patient === patient);
  const v = p?.patient_summary?.cell_tmb_corrected?.median;
  return Number.isFinite(v) ? { value: v, noisy: !!p.noisy } : null;
}

/** Vignette entry (cells, RNA-linked cells, top finding) for one patient, or null. */
export function cardVignette(vignettes, patient) {
  const all = vignettes?.patients;
  const p = Array.isArray(all) ? all.find((x) => x.patient === patient) : all?.[patient];
  if (!p) return null;
  const f = (p.findings || [])[0];
  return { nCells: p.n_cells, nTumor: p.n_tumor, nNormal: p.n_normal, nRna: p.n_rna_linked, headline: f ? { short: f.short, text: f.text } : null };
}
