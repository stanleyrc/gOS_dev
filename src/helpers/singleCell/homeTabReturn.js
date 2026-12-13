// Returning from a patient report to the home page (the "Search Results" breadcrumb or the browser back button):
// the home list remounts, and single-cell datasets would land on the Single-Cell Cohort tab again. The list notes the
// tab it was on when it unmounts; a report view that mounts next confirms it, and the next list mount takes it back
// once (search filters and page live in redux and are unchanged). A list unmount for a dataset (re)load is never
// confirmed, so a dataset switch still lands as before. d3-free so it can be unit tested.

const HOME_TABS = new Set(["cases", "singleCellCohort", "cohorts", "parallelCoordinates"]);
let left = null; // tab the list was on when it last unmounted
let pending = null; // tab to restore on the next list mount

/** The home list unmounts on `tab` (unknown tabs clear it). */
export function noteHomeTabLeft(tab) {
  left = tab && HOME_TABS.has(`${tab}`) ? `${tab}` : null;
}

/** A report view mounted: the list it replaced is the one to come back to. */
export function confirmReportOpened() {
  pending = left;
  left = null;
}

/** The "Search Results" breadcrumb: the next list mount opens the Patients tab. */
export function markBackToResults() {
  pending = "cases";
}

/** The tab to restore on this list mount, or null; consumed (one shot). */
export function takeReturnTab() {
  const tab = pending;
  pending = null;
  left = null;
  return tab;
}

/** Test helper: the pending tab without consuming it. */
export const peekReturnTab = () => pending;

/**
 * How opening / closing a report updates the browser history: "push" when a report opens on a URL without one (so the
 * back button returns to the list), else "replace" (switching reports, closing, deep links that already name it).
 */
export function reportHistoryMode(currentHref, report) {
  let current = null;
  try {
    current = new URL(currentHref).searchParams.get("report");
  } catch (e) {
    current = null;
  }
  return report && !current ? "push" : "replace";
}

/** Whether a popstate left the report (its URL names no report) while one is open. */
export const poppedOutOfReport = (href, openReport) => {
  if (!openReport) return false;
  try {
    return !new URL(href).searchParams.get("report");
  } catch (e) {
    return false;
  }
};
