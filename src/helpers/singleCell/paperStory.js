// The story as the paper tells it: one chapter per Results section and one page per tumor, from
// <dataPath>_cohort/paper_story.json (format gos-paper-story/1). Text, numbers and cell lists are built
// outside this repo from one source file; this module only checks and arranges them. Pure (no d3, no React).

export const PAPER_STORY_FORMAT = "gos-paper-story/1";
/** URL parameter that carries a story button: ?report=<R>&tab=<n>&story=<button id>. */
export const STORY_PARAM = "story";

/** URL parameter that opens the cohort story at a chapter: ?scview=story&chapter=<id>. */
export const CHAPTER_PARAM = "chapter";
/** Element id around the phylogeny and heatmap of the Single-Cell tab. */
export const HEATMAP_ANCHOR = "sc-phylogeny-heatmap";

const asArray = (v) => (Array.isArray(v) ? v : []);
const strings = (v) => asArray(v).filter((s) => typeof s === "string" && s);
const HEATMAPS = ["cn", "snv", "junctions", "drivers"];

/** Whether a dataset shows the paper's story (datasets.json scDefaults.paperStory). */
export const hasPaperStory = (dataset) => Boolean(dataset?.scDefaults?.paperStory);

function normalizeButton(id, b) {
  if (!b || typeof b !== "object" || !b.label) return null;
  if (b.view) return { id, label: `${b.label}`, help: `${b.help || ""}`, view: `${b.view}` };
  if (!b.report || !b.tab) return null;
  return {
    id,
    label: `${b.label}`,
    help: `${b.help || ""}`,
    report: `${b.report}`,
    tab: `${b.tab}`,
    heatmap: HEATMAPS.includes(b.heatmap) ? b.heatmap : null,
    location: typeof b.location === "string" && b.location ? b.location : null,
    select: strings(b.select),
    walks: strings(b.walks),
    genes: strings(b.genes),
    color: typeof b.color === "string" && b.color ? b.color : null,
  };
}

/** Checked story, or null when the file is not one. Buttons that a chapter names but the file lacks are dropped. */
export function normalizePaperStory(raw) {
  if (!raw || typeof raw !== "object" || raw.format !== PAPER_STORY_FORMAT) return null;
  const buttons = {};
  Object.entries(raw.buttons || {}).forEach(([id, b]) => {
    const n = normalizeButton(id, b);
    if (n) buttons[id] = n;
  });
  const figures = {};
  Object.entries(raw.figures || {}).forEach(([id, f]) => {
    if (f?.label) figures[id] = { id, src: f.src ? `${f.src}` : null, label: `${f.label}`, title: `${f.title || ""}`, ratio: f.width > 0 && f.height > 0 ? f.width / f.height : null };
  });
  const block = (c) => ({ text: strings(c.text), figure: figures[c.figure] || null, panels: `${c.panels || ""}`, buttons: strings(c.buttons).map((id) => buttons[id]).filter(Boolean) });
  const chapters = {};
  asArray(raw.chapters).forEach((c) => {
    if (c?.id && c.heading) chapters[c.id] = { id: `${c.id}`, heading: `${c.heading}`, question: `${c.question || ""}`, tumors: strings(c.tumors), ...block(c) };
  });
  const order = strings(raw.order).filter((id) => chapters[id]);
  const tumors = {};
  Object.entries(raw.tumors || {}).forEach(([report, p]) => {
    if (!p?.name) return;
    tumors[report] = {
      report,
      name: `${p.name}`,
      headline: `${p.headline || ""}`,
      lead: Boolean(p.lead),
      cells: `${p.cells || ""}`,
      findings: asArray(p.findings).filter((f) => f && strings(f.text).length).map((f) => ({ title: `${f.title || ""}`, ...block(f) })),
      chapters: strings(p.chapters).filter((id) => chapters[id]),
    };
  });
  return { title: `${raw.title || ""}`, chapters: order.map((id) => chapters[id]), tumors, buttons, figures };
}

/** Text split into runs: *word* is set in italics (gene names). */
export function italicRuns(text) {
  return `${text ?? ""}`
    .split(/(\*[^*\s][^*]*\*)/)
    .filter(Boolean)
    .map((s) => (/^\*[^*]+\*$/.test(s) ? { text: s.slice(1, -1), italic: true } : { text: s, italic: false }));
}

/** Link of a button in the open dataset (its id, never a fixed one). Tests, copies and new tabs all use this address. */
export function buttonHref(button, datasetId, href) {
  const at = new URL(href);
  const p = new URLSearchParams();
  p.set("dataset", `${datasetId}`);
  if (button.view) p.set("scview", button.view);
  else {
    p.set("report", button.report);
    p.set("tab", button.tab);
    p.set(STORY_PARAM, button.id);
  }
  return `${at.origin}${at.pathname}?${p.toString()}`;
}

/** Button text: on the tumor's own page without the leading "NAME: ". */
export function buttonLabel(button, tumorName = null) {
  const lead = `${tumorName}: `;
  if (!tumorName || !button.label.startsWith(lead)) return button.label;
  const rest = button.label.slice(lead.length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Link to a tumor's story page (Summary tab). */
export function tumorHref(report, datasetId, href) {
  const at = new URL(href);
  return `${at.origin}${at.pathname}?${new URLSearchParams({ dataset: `${datasetId}`, report: `${report}`, tab: "12" }).toString()}`;
}

/** Link to a chapter of the cohort story. */
export function chapterHref(chapterId, datasetId, href) {
  const at = new URL(href);
  return `${at.origin}${at.pathname}?${new URLSearchParams({ dataset: `${datasetId}`, scview: "story", [CHAPTER_PARAM]: `${chapterId}` }).toString()}`;
}

/** The button a page address asks for, when it belongs to the open tumor; else null. */
export function linkedButton(story, search, report) {
  const id = new URLSearchParams(search || "").get(STORY_PARAM);
  const b = id ? story?.buttons[id] : null;
  return b && !b.view && `${b.report}` === `${report}` ? b : null;
}

/** The steps a button takes on its tumor's page, in order (the component maps them to dispatches). */
export function buttonSteps(button) {
  if (!button || button.view) return [];
  const steps = [];
  if (button.heatmap) steps.push({ type: "heatmap", value: button.heatmap });
  if (button.location) steps.push({ type: "location", value: button.location });
  if (button.select.length) steps.push({ type: "select", value: button.select });
  if (button.walks.length) steps.push({ type: "walks", value: button.walks });
  if (button.genes.length) steps.push({ type: "genes", value: button.genes });
  if (button.color) steps.push({ type: "color", value: button.color });
  steps.push({ type: "tab", value: button.tab });
  if (button.heatmap || button.select.length) steps.push({ type: "show-heatmap", value: HEATMAP_ANCHOR });
  return steps;
}
