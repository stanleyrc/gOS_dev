// Home page: after an explicit search (header report search, filter form, saved search) the list switches to the
// "Patients" tab (activeTab "cases") so the results are visible. Not on the initial / dataset load, not on the
// "One per patient" switch, and not on the data-type facet. d3-free so it can be unit tested.

// paging / sorting / operators are not a search by themselves
const NEUTRAL_KEYS = new Set(["page", "per_page", "orderId", "operator"]);
// changing either of these is the dedupe switch or the data-type facet: never a reason to switch tabs
const TOGGLE_KEYS = ["dedupe", "data_type"];

const isEmpty = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const norm = (v) => (isEmpty(v) ? null : JSON.stringify(v));
const neutral = (k) => NEUTRAL_KEYS.has(k) || /-?operator$/.test(k);

/** Whether the search filters differ in a key that is a search (texts or a filter), ignoring paging and toggles. */
export function searchChanged(prev = {}, next = {}) {
  const keys = new Set([...Object.keys(prev || {}), ...Object.keys(next || {})]);
  return [...keys].some((k) => !neutral(k) && !TOGGLE_KEYS.includes(k) && norm(prev?.[k]) !== norm(next?.[k]));
}

/**
 * Whether to show the Patients tab after the search filters changed from `prevFilters` to `nextFilters`.
 * `reloading`: the change came with a dataset (re)load (initial load, dataset switch), not a user search.
 * A change that also flips "One per patient" or the data-type facet is that toggle (the form values ride along).
 */
export function shouldShowResultsTab(prevFilters, nextFilters, { activeTab = "cases", reloading = false } = {}) {
  if (activeTab === "cases" || reloading || !prevFilters || !nextFilters) return false;
  if (TOGGLE_KEYS.some((k) => norm(prevFilters[k]) !== norm(nextFilters[k]))) return false;
  return searchChanged(prevFilters, nextFilters);
}
