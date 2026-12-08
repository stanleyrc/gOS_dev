// ATAC (accessibility) beside a group's pseudobulk graph (brief 94, dATAC). A report folder may hold
// atac_groups.json ({ format: "gos-group-atac", groups: { <group id>: { bigwig, peaks, n_cells, ... } },
// units: { <graph unit / picker row id>: <group id> } }; file paths relative to the dataset's dataPath). The panels
// read the group's bigWig for the shown loci (best zoom level for the width), its MACS3 peaks, and divide the signal
// by the shown graph's copy number (ATAC per copy x ploidy), so copy-number changes are not read as accessibility.
// d3-free (jest).

export const GROUP_ATAC_FORMAT = "gos-group-atac";
export const GROUP_ATAC_FILE = "atac_groups.json";
export const MIN_CN = 0.05; // CN at or below: no per-copy value (gap)

const bare = (c) => `${c ?? ""}`.replace(/^chr/i, "");

/** Validated index (null when absent or another format). */
export function parseGroupAtac(json) {
  if (!json || typeof json !== "object" || json.format !== GROUP_ATAC_FORMAT || typeof json.groups !== "object") return null;
  return { ...json, groups: json.groups || {}, units: json.units || {} };
}

/** ATAC entry of a group id, or of a graph unit (picker row) id; null when none. */
export function atacEntryFor(index, { group = null, unit = null } = {}) {
  if (!index) return null;
  const gid = group != null && index.groups[group] ? group : unit != null ? index.units[unit] : null;
  const e = gid != null ? index.groups[gid] : null;
  return e ? { ...e, group: gid } : null;
}

/**
 * Shown genome windows (Settings.domains: [from, to] on the concatenated genome) -> chromosome regions
 * [{ chrom, start, end }] with 0-based half-open bp coordinates, plus bp per pixel for `widthPx`.
 */
export function domainsToRegions(domains, chromoBins, widthPx = 1000) {
  const chroms = Object.values(chromoBins || {}).filter((c) => c && Number.isFinite(c.startPlace));
  const total = (domains || []).reduce((s, d) => s + Math.max(0, d[1] - d[0]), 0);
  const regions = [];
  (domains || []).forEach(([from, to]) => {
    chroms.forEach((c) => {
      const a = Math.max(from, c.startPlace);
      const b = Math.min(to, c.endPlace);
      if (b <= a) return;
      const sp = c.startPoint ?? 1;
      regions.push({ chrom: `${c.chromosome}`, start: Math.max(0, a - c.startPlace + sp - 1), end: b - c.startPlace + sp });
    });
  });
  return { regions, bpPerPixel: total / Math.max(1, widthPx) };
}

/** Packed 0xRRGGBB of a chromosome's color (the scatter plot's color attribute). */
export function packColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(`${hex || ""}`.trim());
  if (m) return parseInt(m[1], 16);
  const rgb = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/i.exec(`${hex || ""}`);
  return rgb ? (Number(rgb[1]) << 16) + (Number(rgb[2]) << 8) + Number(rgb[3]) : 0x4a6fa5;
}

/** Concatenated-genome x of a 1-based position on a chromosome (null when the chromosome is not shown). */
export function placeOf(chromoBins, chrom, pos) {
  const c = chromoBins?.[bare(chrom)] || chromoBins?.[`chr${bare(chrom)}`];
  if (!c) return null;
  return c.startPlace + pos - (c.startPoint ?? 1);
}

/** Sorted copy-number intervals by chromosome from graph intervals ({ chromosome, startPoint, endPoint, y }). */
export function cnByChrom(intervals) {
  const by = new Map();
  (intervals || []).forEach((iv) => {
    const y = Number(iv?.y);
    if (!iv || !Number.isFinite(y)) return;
    const c = bare(iv.chromosome);
    if (!by.has(c)) by.set(c, []);
    by.get(c).push({ start: Number(iv.startPoint), end: Number(iv.endPoint), cn: y });
  });
  by.forEach((v) => v.sort((a, b) => a.start - b.start));
  return by;
}

/** CN at a 1-based position (null when no interval covers it). */
export function cnAt(byChrom, chrom, pos) {
  const v = byChrom?.get(bare(chrom));
  if (!v || !v.length) return null;
  let lo = 0;
  let hi = v.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (v[mid].end < pos) lo = mid + 1;
    else if (v[mid].start > pos) hi = mid - 1;
    else return v[mid].cn;
  }
  return null;
}

/**
 * bigWig records per region ([{ chrom, values: [{ start, end, value }] }]) -> ScatterPlotPanel inputs (x at the bin
 * midpoint). perCopy: { byChrom, ploidy } divides each value by the CN there and multiplies by the ploidy.
 */
export function signalToPoints(parts, chromoBins, { perCopy = null } = {}) {
  const x = [];
  const y = [];
  const color = [];
  parts.forEach(({ chrom, values }) => {
    const c = chromoBins?.[bare(chrom)];
    if (!c) return;
    const col = packColor(c.color);
    (values || []).forEach((r) => {
      if (!Number.isFinite(r.value)) return;
      const mid = Math.floor((r.start + r.end) / 2) + 1;
      let v = r.value;
      if (perCopy) {
        const cn = cnAt(perCopy.byChrom, chrom, mid);
        if (cn == null || cn <= MIN_CN) return;
        v = (v / cn) * (perCopy.ploidy || 2);
      }
      x.push(placeOf(chromoBins, chrom, mid));
      y.push(v);
      color.push(col);
    });
  });
  return toScatter(x, y, color);
}

/** Peaks (parsePeaks Map) inside the regions -> points at the summit (or midpoint), y = fold enrichment (signal). */
export function peaksToPoints(byChrom, regions, chromoBins) {
  const x = [];
  const y = [];
  const color = [];
  (regions || []).forEach(({ chrom, start, end }) => {
    const list = byChrom?.get(bare(chrom)) || [];
    const col = packColor(chromoBins?.[bare(chrom)]?.color);
    list.forEach((p) => {
      if (p.end <= start || p.start >= end) return;
      const at = p.summit != null && Number.isFinite(p.summit) && p.summit >= 0 ? p.start + p.summit + 1 : Math.floor((p.start + p.end) / 2) + 1;
      const v = Number.isFinite(p.signal) ? p.signal : p.score;
      x.push(placeOf(chromoBins, chrom, at));
      y.push(v);
      color.push(col);
    });
  });
  return toScatter(x, y, color);
}

function toScatter(x, y, color) {
  const n = x.length;
  const hi = new Array(n);
  const lo = new Array(n);
  for (let i = 0; i < n; i += 1) {
    hi[i] = Math.fround(x[i]);
    lo[i] = x[i] - hi[i];
  }
  return { dataPointsX: x, dataPointsXHigh: hi, dataPointsXLow: lo, dataPointsY1: y, dataPointsY2: y, dataPointsColor: color, hasFit: false };
}
