// Which genome graphs a card shows, when a dataset is drawn on another graph set than the live app (scDefaults.graphSet).
// graph_set.json lies in the report folder and in _cohort/:
//   { label, status, note, counts: [{ label, value, tip }], sources: [{ what, from, tabs, note }] }
//   from: "new" (the graph set of this dataset), "in_use" (the graphs of the live app), "none" (not available), "other" (reads, SNVs, RNA)
export const GRAPH_SET_FILE = "graph_set.json";

export const SOURCE_KINDS = {
  new: { color: "green", order: 0 },
  in_use: { color: "orange", order: 1 },
  none: { color: "red", order: 2 },
  other: { color: "default", order: 3 },
};

/** The file with unknown kinds and empty rows left out; null when it is not usable. */
export function parseGraphSet(doc) {
  if (!doc || typeof doc !== "object" || !doc.label) return null;
  const sources = (Array.isArray(doc.sources) ? doc.sources : [])
    .filter((s) => s && s.what && SOURCE_KINDS[s.from])
    .map((s) => ({ what: `${s.what}`, from: s.from, tabs: (s.tabs || []).map(Number), note: s.note || "" }))
    .sort((a, b) => SOURCE_KINDS[a.from].order - SOURCE_KINDS[b.from].order);
  return { label: `${doc.label}`, status: doc.status || "", note: doc.note || "", newName: doc.new_name || doc.label, counts: Array.isArray(doc.counts) ? doc.counts : [], sources };
}

/** Text of a source kind; `newName` is the short name of the graph set of this dataset. */
export function kindText(kind, newName) {
  if (kind === "new") return `from ${newName}`;
  if (kind === "in_use") return "from the graphs in use";
  if (kind === "none") return "not available";
  return "not from graphs";
}

/** Sources of one tab, grouped by kind and without the kind "other": [{ from, items: [what] }]. Rows without tabs belong to every tab. */
export function tabSources(set, tab) {
  const rows = (set?.sources || []).filter((s) => s.from !== "other" && (!s.tabs.length || s.tabs.includes(Number(tab))));
  return ["new", "in_use", "none"].map((from) => ({ from, items: rows.filter((s) => s.from === from).map((s) => s.what) })).filter((g) => g.items.length);
}
