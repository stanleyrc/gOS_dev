// Sub-views of the Single-Cell Cohort tab, in order of importance, grouped,
// labels and one-line purposes live in translations
// (cohort.view-<key>, cohort.purpose-<key>, cohort.group-<group>). Pure data + helpers.

export const COHORT_VIEW_GROUPS = ["paper", "findings", "genome", "evolution", "rna", "explore", "guide"];

// one tab per manuscript figure, in the paper's order (paperFigureId maps a key to the manifest's figure label)
// outline v7 (2026-11-17): main figures 1-7 and supplements S8-S16; the 11-09 set (S1, S3, S6, S7, V1-V6) stays reachable
// as "previous" builds through each figure's version menu and through old links (LEGACY_PAPER_TABS)
export const PAPER_FIGURE_TABS = ["1", "2", "3", "4", "5", "6", "7", "S8", "S9", "S10", "S11", "S12", "S13", "S14", "S15", "S16c"];
export const LEGACY_PAPER_TABS = ["S1", "S3", "S6", "S7", "V1", "V2", "V3", "V4", "V5", "V6"];

export const COHORT_VIEWS = [
  ...PAPER_FIGURE_TABS.map((n) => ({ key: `paperfig${n}`, group: "paper" })),
  ...LEGACY_PAPER_TABS.map((n) => ({ key: `paperfig${n}`, group: "paper", legacy: true })),
  { key: "overview", group: "findings" },
  { key: "portrait", group: "findings" },
  { key: "reports", group: "findings" },
  { key: "story", group: "findings" },
  { key: "notinpaper", group: "findings", paperStoryOnly: true }, // earlier story text and findings; datasets with scDefaults.paperStory
  { key: "samples", group: "findings" },
  { key: "drivers", group: "genome" },
  { key: "subclonal", group: "genome" },
  { key: "oncoprint", group: "genome" },
  { key: "tsghits", group: "genome" },
  { key: "clinical", group: "genome" },
  { key: "amplicons", group: "genome" },
  { key: "walks", group: "genome" },
  { key: "ecplast", group: "genome" },
  { key: "bulk", group: "genome" },
  { key: "mutations", group: "genome" },
  { key: "treeshape", group: "evolution" },
  { key: "aligned", group: "evolution" },
  { key: "associations", group: "evolution" },
  { key: "eventassoc", group: "evolution" },
  { key: "clades", group: "evolution" },
  { key: "rna", group: "rna" },
  { key: "rnacovde", group: "rna" },
  { key: "cnexpr", group: "rna" },
  { key: "events", group: "explore" },
  { key: "catalog", group: "explore" },
  { key: "scatter", group: "explore" },
  { key: "qc", group: "explore" },
  { key: "figures", group: "explore" },
  { key: "welcome", group: "guide" },
  { key: "methods", group: "guide" },
  { key: "concepts", group: "guide" },
];

const KEYS = new Set(COHORT_VIEWS.map((v) => v.key));

const PAPER_KEY = /^paperfig([A-Z]?\d+[a-z]?)$/;

/** The view to open: a known key or any paper-figure key (tabs come from the manifest), else the overview. */
export function resolveCohortView(key) {
  return KEYS.has(key) || PAPER_KEY.test(`${key ?? ""}`) ? key : "overview";
}

/** View record by key (overview for unknown keys; paper-figure keys not in the static list belong to "paper"). */
export function cohortView(key) {
  const k = resolveCohortView(key);
  return COHORT_VIEWS.find((v) => v.key === k) || { key: k, group: "paper" };
}

/**
 * Figure tab numbers ("1" ... "7", "S8" ... "S16c") from the paper-figure manifest: the labels "Fig <n>" of the current
 * (non-previous) figures in manifest order; variants ("Fig S10 method") are reached from their main figure. Falls back to
 * the static list while the manifest loads. Figures without an explicit group are skipped when others have one.
 */
export function paperTabsOf(figures) {
  const out = [];
  // when the sync marks its figures with a group, entries without one are older builds (e.g. the 11-09 S1 / V1 pages)
  const all = figures || [];
  const synced = all.some((f) => f?.explicitGroup) ? all.filter((f) => f?.explicitGroup) : all;
  synced.forEach((f) => {
    if (!f || f.group === "previous") return;
    const m = /^Fig ([A-Z]?\d+[a-z]?)$/.exec(`${f.label ?? ""}`.trim());
    if (m && !out.includes(m[1])) out.push(m[1]);
  });
  return out.length ? out : PAPER_FIGURE_TABS;
}

/** Whether a view starts a new group in the tab bar (gets a divider before it). */
export function startsGroup(key) {
  const k = COHORT_VIEWS.findIndex((v) => v.key === key);
  return k > 0 && COHORT_VIEWS[k - 1].group !== COHORT_VIEWS[k].group;
}

/**
 * Views of one group, in tab order. With the paper's story (scDefaults.paperStory) the findings group leads with it, and the
 * earlier story and key findings share one tab, "Not in the paper"; without it that tab does not exist.
 */
export function viewsInGroup(group, { paperStory = false } = {}) {
  const views = COHORT_VIEWS.filter((v) => v.group === group && !v.legacy); // legacy views: links only, no tab
  if (!paperStory) return views.filter((v) => !v.paperStoryOnly);
  if (group !== "findings") return views;
  const rest = views.filter((v) => !["story", "reports", "notinpaper"].includes(v.key));
  return [...["story"].map((k) => views.find((v) => v.key === k)), ...rest, views.find((v) => v.key === "notinpaper")];
}

/** Figure label ("Fig 4") of a paper-figure tab key ("paperfig4"), else null. */
export function paperFigureLabel(key) {
  const m = PAPER_KEY.exec(`${key ?? ""}`);
  return m ? `Fig ${m[1]}` : null;
}

/**
 * Views a dataset shows: its `cohortViews` list (dataset entry in datasets.json, e.g. a bulk cohort shown
 * single-cell style that has no trees, SNVs or RNA), in that order; every view when the list is absent.
 */
export function datasetCohortViews(dataset) {
  const keys = Array.isArray(dataset?.cohortViews) ? dataset.cohortViews.filter((k) => KEYS.has(k)) : null;
  if (!keys || !keys.length) return COHORT_VIEWS;
  return keys.map((k) => COHORT_VIEWS.find((v) => v.key === k));
}

/** Groups that still have a view in `views`, in the standard group order. */
export function groupsOfViews(views) {
  const present = new Set(views.map((v) => v.group));
  return COHORT_VIEW_GROUPS.filter((g) => present.has(g));
}

/** Whether a dataset restricts its views (a non-empty `cohortViews` list with at least one known key). */
export function hasDatasetViewList(dataset) {
  return Array.isArray(dataset?.cohortViews) && dataset.cohortViews.some((k) => KEYS.has(k));
}

/** Whether `key` is a view the dataset can show: any resolvable view (incl. manifest paper figures) unless it has a list. */
export function datasetShowsView(dataset, key) {
  if (!hasDatasetViewList(dataset)) return resolveCohortView(key) === key;
  return datasetCohortViews(dataset).some((v) => v.key === key);
}

/**
 * Tab bar layout of the cohort panel. Datasets without `cohortViews` get every group, the paper group's tabs from the
 * manifest (`paperTabs`) and the static views elsewhere (the single-cell GBM layout). Datasets with a list get only the
 * groups and views on it, in list order. Returns { groups, activeGroup, views: [{ key, figure }], firstView(group) };
 * `figure` is the paper figure number ("4", "S10") for paper tabs, else null. `hidePaper` (scDefaults.noPaperFigures)
 * drops the paper group.
 */
export function cohortTabLayout(dataset, view, paperTabs = PAPER_FIGURE_TABS, { hidePaper = false } = {}) {
  const full = cohortTabLayoutAll(dataset, view, paperTabs);
  if (!hidePaper) return full;
  const groups = full.groups.filter((g) => g !== "paper");
  if (full.activeGroup !== "paper") return { ...full, groups };
  const fallback = cohortTabLayoutAll(dataset, full.firstView(groups[0]) || "overview", paperTabs);
  return { ...fallback, groups };
}

function cohortTabLayoutAll(dataset, view, paperTabs) {
  const figureOf = (key) => PAPER_KEY.exec(`${key ?? ""}`)?.[1] ?? null;
  const opts = { paperStory: Boolean(dataset?.scDefaults?.paperStory) };
  if (!hasDatasetViewList(dataset)) {
    const activeGroup = cohortView(view)?.group || COHORT_VIEW_GROUPS[0];
    const views =
      activeGroup === "paper"
        ? (paperTabs?.length ? paperTabs : PAPER_FIGURE_TABS).map((n) => ({ key: `paperfig${n}`, figure: n }))
        : viewsInGroup(activeGroup, opts).map((v) => ({ key: v.key, figure: null }));
    return { groups: COHORT_VIEW_GROUPS, activeGroup, views, firstView: (g) => viewsInGroup(g, opts)[0]?.key };
  }
  const shown = datasetCohortViews(dataset);
  const groups = groupsOfViews(shown);
  const activeGroup = shown.find((v) => v.key === view)?.group || groups[0];
  const inGroup = (g) => shown.filter((v) => v.group === g);
  const views = inGroup(activeGroup).map((v) => ({ key: v.key, figure: figureOf(v.key) }));
  return { groups, activeGroup, views, firstView: (g) => (inGroup(g)[0] || viewsInGroup(g, opts)[0])?.key };
}
