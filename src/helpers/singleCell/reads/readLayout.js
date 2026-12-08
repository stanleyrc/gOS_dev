// Read layout for the gOS read viewer prototype: CIGAR walking, mismatches
// against the reference, coverage with allele counts, igv.js-compatible
// sorting, grouping and row packing, read colors and popup text.
// Pure and d3-free; reads are the objects bamParse.decodeRecord returns
// (0-based start, exclusive end).

export const ALLELE_THRESHOLD = 0.2; // igv.js default "allele frequency threshold" for colored coverage

/** Base colors (light / dark). Muted relative to igv.js, same hue order (A green, C blue, G amber, T red). */
export const BASE_COLORS = {
  light: { A: "#2b8a3e", C: "#1864ab", G: "#d9480f", T: "#c92a2a", N: "#868e96", del: "#495057" },
  dark: { A: "#69db7c", C: "#74c0fc", G: "#ffa94d", T: "#ff8787", N: "#adb5bd", del: "#ced4da" },
};

/** Read fill colors by strand, light / dark (igv.js: pink forward, blue reverse; here quieter). */
export const STRAND_COLORS = {
  light: { "+": "#e9b4b4", "-": "#b4c8e9", none: "#c8c8c8" },
  dark: { "+": "#7a4b4b", "-": "#4b5f7a", none: "#5a5a5a" },
};

export const INSERTION_COLOR = { light: "#7048e8", dark: "#b197fc" };

/** CIGAR walk: aligned blocks, insertions, deletions, skips (N) and soft clips, in reference coordinates. */
export function readSegments(read) {
  const blocks = [];
  const ins = [];
  const dels = [];
  const gaps = [];
  let clipLeft = null;
  let clipRight = null;
  let ref = read.start;
  let q = 0;
  read.cigar.forEach((c, k) => {
    switch (c.op) {
      case "M":
      case "=":
      case "X":
        blocks.push({ refStart: ref, readStart: q, len: c.len });
        ref += c.len;
        q += c.len;
        break;
      case "I":
        ins.push({ refPos: ref, readStart: q, len: c.len, seq: read.seq.slice(q, q + c.len) });
        q += c.len;
        break;
      case "D":
        dels.push({ refStart: ref, len: c.len });
        ref += c.len;
        break;
      case "N":
        gaps.push({ refStart: ref, len: c.len });
        ref += c.len;
        break;
      case "S": {
        const clip = { len: c.len, readStart: q, seq: read.seq.slice(q, q + c.len) };
        // leading clip (only H may precede it) extends left of the start; trailing clip right of the end
        if (blocks.length === 0 && dels.length === 0 && k <= 1) {
          clip.refStart = ref - c.len;
          clipLeft = clip;
        } else {
          clip.refStart = ref;
          clipRight = clip;
        }
        q += c.len;
        break;
      }
      default:
        break; // H, P: consume nothing
    }
  });
  return { blocks, ins, dels, gaps, clipLeft, clipRight };
}

/**
 * Non-reference bases: [{ pos (0-based ref), base, qual, clipped }]. `ref` is the reference string starting at
 * 0-based `refStart`. Soft-clipped bases are compared too (igv.js "show soft clips"), flagged clipped.
 */
export function readMismatches(read, ref, refStart, { softClips = true } = {}) {
  const out = [];
  if (!ref || read.seq === "*" || !read.seq) return out;
  const seg = read.segments || readSegments(read);
  const cmp = (pos, qi, clipped) => {
    const r = ref[pos - refStart];
    const b = read.seq[qi];
    if (r === undefined || b === undefined) return;
    if (b !== r && b !== "=" && r !== "N") out.push({ pos, base: b, qual: read.qual ? read.qual[qi] : null, clipped });
  };
  seg.blocks.forEach((bl) => {
    for (let k = 0; k < bl.len; k += 1) cmp(bl.refStart + k, bl.readStart + k, false);
  });
  if (softClips) {
    [seg.clipLeft, seg.clipRight].forEach((cl) => {
      if (!cl) return;
      for (let k = 0; k < cl.len; k += 1) cmp(cl.refStart + k, cl.readStart + k, true);
    });
  }
  return out;
}

/** The read's call at a 0-based reference position: a base, "del", or null (not covered / skipped). */
export function baseAt(read, pos) {
  if (pos < read.start || pos >= read.end) return null;
  const seg = read.segments || readSegments(read);
  for (const bl of seg.blocks) if (pos >= bl.refStart && pos < bl.refStart + bl.len) return read.seq[bl.readStart + pos - bl.refStart] || null;
  for (const d of seg.dels) if (pos >= d.refStart && pos < d.refStart + d.len) return "del";
  return null;
}

/** Per-position coverage over [beg, end): [{ pos, total, A, C, G, T, N, del, ins, refBase, alt }]; alt = non-ref fraction >= threshold. */
export function computeCoverage(reads, ref, refStart, beg, end, threshold = ALLELE_THRESHOLD) {
  const n = Math.max(0, end - beg);
  const cov = Array.from({ length: n }, (_, k) => ({ pos: beg + k, total: 0, A: 0, C: 0, G: 0, T: 0, N: 0, del: 0, ins: 0 }));
  reads.forEach((r) => {
    const seg = r.segments || readSegments(r);
    seg.blocks.forEach((bl) => {
      for (let k = 0; k < bl.len; k += 1) {
        const i = bl.refStart + k - beg;
        if (i < 0 || i >= n) continue;
        const b = r.seq[bl.readStart + k];
        const c = cov[i];
        c.total += 1;
        if (b in c) c[b] += 1;
        else c.N += 1;
      }
    });
    seg.dels.forEach((d) => {
      for (let k = 0; k < d.len; k += 1) {
        const i = d.refStart + k - beg;
        if (i >= 0 && i < n) cov[i].del += 1;
      }
    });
    seg.ins.forEach((x) => {
      const i = x.refPos - beg;
      if (i >= 0 && i < n) cov[i].ins += 1;
    });
  });
  cov.forEach((c) => {
    c.refBase = ref ? ref[c.pos - refStart] || null : null;
    const nonRef = c.refBase ? c.total - (c[c.refBase] || 0) : 0;
    c.alt = c.total > 0 && c.refBase != null && nonRef / c.total >= threshold;
  });
  return cov;
}

/**
 * igv.js "sort by base" at 0-based `pos`, direction ASC: igv.js scores a read +4 for the reference base and
 * -(count of its base) for a mismatch, so ASC puts the most common alt allele on top, then rarer alts, then
 * reference reads, then reads not covering the site. Same here.
 */
export function sortByBase(reads, pos, refBase) {
  const counts = {};
  reads.forEach((r) => {
    const b = baseAt(r, pos);
    if (b) counts[b] = (counts[b] || 0) + 1;
  });
  const score = (r) => {
    const b = baseAt(r, pos);
    if (b == null) return Number.MAX_SAFE_INTEGER;
    if (b === refBase) return 4;
    return -(counts[b] || 0);
  };
  return reads
    .map((r, k) => ({ r, k, s: score(r) }))
    .sort((a, b) => a.s - b.s || a.r.start - b.r.start || a.k - b.k)
    .map((x) => x.r);
}

/** Group key of a read: "strand", "tag:XX", "mapq0", or null for one group. */
export function groupKey(read, by) {
  if (!by) return "";
  if (by === "strand") return read.strand;
  if (by.startsWith("tag:")) {
    const v = read.tags[by.slice(4)];
    return v == null ? "(none)" : `${v}`;
  }
  if (by === "split") return read.tags.SA ? "split" : "not split";
  return "";
}

/** Reads split into ordered groups [{ key, reads }] (keys sorted, "(none)" last). */
export function groupReads(reads, by) {
  const m = new Map();
  reads.forEach((r) => {
    const k = groupKey(r, by);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  });
  return [...m.entries()]
    .sort((a, b) => (a[0] === "(none)") - (b[0] === "(none)") || `${a[0]}`.localeCompare(`${b[0]}`, undefined, { numeric: true }))
    .map(([key, rs]) => ({ key, reads: rs }));
}

/** Visual extent of a read (soft clips included when shown). */
export const extentOf = (r, softClips) => {
  if (!softClips) return [r.start, r.end];
  const seg = r.segments || readSegments(r);
  return [seg.clipLeft ? seg.clipLeft.refStart : r.start, seg.clipRight ? seg.clipRight.refStart + seg.clipRight.len : r.end];
};

/**
 * Rows of non-overlapping reads. With `pos`, reads covering it get the top rows in `reads` order (the sort),
 * as igv.js does after a sort; the rest pack greedily by start. `gap` bp between reads in a row.
 */
export function packReads(reads, { pos = null, gap = 2, softClips = true } = {}) {
  const rows = [];
  const rowEnd = [];
  const intervals = [];
  const fits = (row, s, e) => intervals[row].every(([a, b]) => e + gap <= a || s >= b + gap);
  const place = (r, forceNew) => {
    const [s, e] = extentOf(r, softClips);
    if (!forceNew) {
      for (let k = 0; k < rows.length; k += 1) {
        if (fits(k, s, e)) {
          rows[k].push(r);
          intervals[k].push([s, e]);
          rowEnd[k] = Math.max(rowEnd[k], e);
          return;
        }
      }
    }
    rows.push([r]);
    intervals.push([[s, e]]);
    rowEnd.push(e);
  };
  const covering = pos == null ? [] : reads.filter((r) => r.start <= pos && r.end > pos);
  const set = new Set(covering);
  covering.forEach((r) => place(r, true));
  reads
    .filter((r) => !set.has(r))
    .sort((a, b) => extentOf(a, softClips)[0] - extentOf(b, softClips)[0])
    .forEach((r) => place(r, false));
  return rows;
}

/** Supplementary alignments from the SA tag: [{ chr, pos (1-based), strand, cigar, mapq, nm }]. */
export function splitAlignments(read) {
  const sa = read.tags && read.tags.SA;
  if (!sa) return [];
  return `${sa}`
    .split(";")
    .filter(Boolean)
    .map((s) => {
      const [chr, pos, strand, cigar, mapq, nm] = s.split(",");
      return { chr, pos: +pos, strand, cigar, mapq: +mapq, nm: +nm };
    });
}

export const cigarString = (r) => r.cigar.map((c) => `${c.len}${c.op}`).join("") || "*";

const FLAG_NAMES = [
  [1, "paired"], [2, "proper pair"], [4, "unmapped"], [8, "mate unmapped"], [16, "reverse"], [32, "mate reverse"],
  [64, "read 1"], [128, "read 2"], [256, "secondary"], [512, "QC fail"], [1024, "duplicate"], [2048, "supplementary"],
];
export const flagNames = (flag) => FLAG_NAMES.filter(([b]) => flag & b).map(([, n]) => n);

/** Popup rows [[label, value]] for a read; `refName` resolves refId, `pos` (0-based) adds the base there. */
export function readPopupRows(read, { refName = (id) => `${id}`, pos = null } = {}) {
  const rows = [
    ["Read", read.name],
    ["Location", `${refName(read.refId)}:${(read.start + 1).toLocaleString()}-${read.end.toLocaleString()} (${read.strand})`],
    ["CIGAR", cigarString(read)],
    ["MAPQ", `${read.mapq}`],
  ];
  if (pos != null) {
    const b = baseAt(read, pos);
    if (b) {
      const seg = read.segments || readSegments(read);
      const bl = seg.blocks.find((x) => pos >= x.refStart && pos < x.refStart + x.len);
      const q = bl && read.qual ? read.qual[bl.readStart + pos - bl.refStart] : null;
      rows.push(["Base here", `${b}${q != null ? ` (Q${q})` : ""} at ${(pos + 1).toLocaleString()}`]);
    }
  }
  const f = flagNames(read.flag);
  if (f.length) rows.push(["Flags", f.join(", ")]);
  if (read.tags.RG != null) rows.push(["Read group", `${read.tags.RG}`]);
  if (read.tags.NM != null) rows.push(["Edit distance", `${read.tags.NM}`]);
  if (read.flag & 1 && read.mateRefId >= 0) rows.push(["Mate", `${refName(read.mateRefId)}:${(read.matePos + 1).toLocaleString()} · insert ${Math.abs(read.tlen).toLocaleString()}`]);
  splitAlignments(read).forEach((s, k) => rows.push([k ? "" : "Split to", `${s.chr}:${s.pos.toLocaleString()} (${s.strand}) ${s.cigar} MAPQ ${s.mapq}`]));
  Object.keys(read.tags)
    .filter((k) => !["RG", "NM", "SA", "MD"].includes(k))
    .forEach((k) => {
      const v = read.tags[k];
      rows.push([k, Array.isArray(v) ? `[${v.length}]` : `${v}`.length > 40 ? `${`${v}`.slice(0, 40)}…` : `${v}`]);
    });
  return rows;
}

/** Parse "chr7:55,019,017-55,019,317" -> { chr, start, end } (1-based inclusive), or null. */
export function parseLocus(s) {
  const m = /^([^:\s]+):([\d,]+)(?:-([\d,]+))?$/.exec(`${s || ""}`.trim());
  if (!m) return null;
  const a = +m[2].replace(/,/g, "");
  const b = m[3] ? +m[3].replace(/,/g, "") : a;
  return { chr: m[1], start: Math.min(a, b), end: Math.max(a, b) };
}

/** Annotate reads with their CIGAR segments once (layout and drawing reuse them). */
export function prepareReads(reads) {
  reads.forEach((r) => {
    if (!r.segments) r.segments = readSegments(r);
  });
  return reads;
}

/** Reads kept by an igv.js-style track filter `(al) => bool`, where al.tags() returns the tag object. */
export function applyIgvFilter(reads, filter) {
  if (typeof filter !== "function") return reads;
  return reads.filter((r) => {
    try {
      return filter({ ...r, tags: () => r.tags });
    } catch (e) {
      return true;
    }
  });
}

/** igv.js default alignment filters: drop secondary, QC-fail and duplicate reads (flags 0x100, 0x200, 0x400). */
export const passesDefaultFilters = (r) => (r.flag & 0x700) === 0;
