// Name of the home (report list) tab by what the dataset holds (brief ho): "Patients" when every report is a patient
// record (single-cell GBM), "Samples" otherwise (cell lines, bulk, droplet Hi-C) or when the two are mixed. Per-cell
// rows (entry_type "cell") are not reports. d3-free.
export function homeTabLabel(datafiles) {
  const reports = (Array.isArray(datafiles) ? datafiles : []).filter((r) => r && `${r.entry_type || ""}`.toLowerCase() !== "cell");
  if (!reports.length) return "Samples";
  const sampleLike = (r) => [].concat(r.data_type || []).some((t) => /hic|cell_line|bulk/i.test(`${t}`));
  return reports.every((r) => `${r.entry_type || ""}`.toLowerCase() === "patient" && !sampleLike(r)) ? "Patients" : "Samples";
}

// The card title (brief ho): a record's display_name when set; for patient records the patient name without the build /
// version suffix ("BWH69_v7d5_c11" -> "BWH69"); other records (samples, cell lines: "GBM39-ER") keep their id.
export function cardName(record) {
  if (!record) return "";
  const id = `${record.pair ?? record.caseReportId ?? ""}`;
  const shown = record.display_name || record.card_name || record.patient || record.sample;
  if (shown) return `${shown}`;
  if (`${record.entry_type || ""}`.toLowerCase() !== "patient") return id;
  const m = /^([A-Za-z]+[0-9]+)(?:_|$)/.exec(id);
  return m ? m[1] : id;
}
