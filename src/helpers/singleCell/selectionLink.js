// Deep links that carry a cell selection out of a figure panel and into a
// patient's own view. The selected cells travel in the URL as a saved group
// (?scgroups=, read by savedGroups) named by ?scsel=, which is the same
// mechanism the clade and saved-group links already use - so a link made here
// opens the patient with exactly those cells selected and nothing else.
//
// d3-free and side-effect-free so it can be unit tested: pass `search` and
// `pathname` explicitly; they default to the current location.
import { encodeGroups } from "./savedGroups";

/** Single-Cell tab: phylogeny + heatmap + per-cell tracks (where clades and graphs are). */
export const SINGLE_CELL_TAB = "7";

/** Params that describe "where we are now" in a figure view and must not leak into a patient link. */
const FIGURE_PARAMS = ["scview", "figmode", "figpanel", "figpatient", "figwalk", "figlayout", "scsel", "scgroups", "location"];

/**
 * Name for the saved group that carries a selection. Kept short, readable and
 * stable (it is shown as a tag in the patient view and appears in the URL),
 * and always carries the count so two selections from the same panel differ.
 */
export function selectionGroupName(label, n, patient) {
  const base = `${label ?? ""}`.trim().replace(/\s+/g, " ");
  const count = Number.isFinite(n) ? `${n} cell${n === 1 ? "" : "s"}` : "cells";
  if (!base) return patient ? `${count} (${patient})` : count;
  // Panels build labels like "41 EGFR cells, CN 10-60" - the count leads, with
  // the class name before "cells" - so a label that already opens with this
  // selection's own count does not get a second one appended.
  return Number.isFinite(n) && new RegExp(`^${n}\\b`).test(base) ? base : `${base} (${count})`;
}

/**
 * gOS link opening `patient` with `cells` selected as a saved group.
 * Returns null when there is nothing to link to, so callers can hide the action.
 */
export function cellsUrl(patient, cells, name, { tab = SINGLE_CELL_TAB, locus = null, search = undefined, pathname = undefined } = {}) {
  // An empty `cells` is legitimate: it gives a plain link to the patient with
  // no selection carried over. Only a missing patient has nothing to link to.
  const ids = [...new Set((cells || []).filter(Boolean))];
  if (!patient) return null;
  const p = new URLSearchParams(search === undefined ? window.location.search : search);
  FIGURE_PARAMS.forEach((k) => p.delete(k));
  p.set("report", patient);
  p.set("tab", `${tab}`);
  if (ids.length) {
    const groupName = name || selectionGroupName(null, ids.length, patient);
    p.set("scgroups", encodeGroups({ [patient]: [{ name: groupName, cells: ids }] }));
    p.set("scsel", groupName);
  }
  if (locus && locus.chr != null && locus.from != null && locus.to != null) {
    p.set("location", `${locus.chr}:${locus.from}-${locus.chr}:${locus.to}`);
  }
  return `${pathname === undefined ? window.location.pathname : pathname}?${p.toString()}`;
}

/**
 * The same link for a shared selection object ({ patient, cells:Set, label }).
 * Null when the selection is empty, so the button can be hidden rather than dead.
 */
export function selectionUrl(selection, opts = {}) {
  if (!selection || !selection.patient || !selection.cells?.size) return null;
  const ids = [...selection.cells];
  return cellsUrl(selection.patient, ids, selectionGroupName(selection.label, ids.length, selection.patient), opts);
}
