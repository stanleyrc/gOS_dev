// "Zoom to an amplicon" (brief ho): one option per amplicon / ecDNA of the patient, plus multi-amplicon combinations,
// from amplicon_catalog.json (srctools ho_demo_261202/ho_amplicon_catalog.py: the per-patient amplicon catalog with the
// ecDNA call on JaBbA copy number) or, without it, from the amplicon walks (walks.json). Choosing one sets the genome
// domains to its segments (several segments = a multi-region view). d3-free.
import { ampliconRegions } from "./ampliconRegions";

const mb = (x) => (x / 1e6).toFixed(1);

/** "chr7 54.6–55.8 Mb" for one chromosome, "chr2 15.8–16.7 Mb + chr12 57.7–57.8 Mb" for several. */
export function segmentsText(segments) {
  const byChr = new Map();
  (segments || []).forEach((s) => {
    const k = `${s.chr}`.replace(/^chr/, "");
    const cur = byChr.get(k);
    byChr.set(k, cur ? { start: Math.min(cur.start, s.start), end: Math.max(cur.end, s.end) } : { start: s.start, end: s.end });
  });
  return [...byChr.entries()].map(([c, r]) => `chr${c} ${mb(r.start)}–${mb(r.end)} Mb`).join(" + ");
}

/** Options [{ value, label, title, segments }] from amplicon_catalog.json (doc.amplicons) or walks. */
export function ampliconOptions(catalog, walks) {
  const list = Array.isArray(catalog?.amplicons) ? catalog.amplicons : null;
  if (list && list.length) {
    return list
      .filter((a) => Array.isArray(a.segments) && a.segments.length)
      .map((a) => ({
        value: `${a.id}`,
        label: `${a.label || a.name || a.id} (${segmentsText(a.segments)})`,
        title: a.note || a.call_text || "",
        short: a.short || null,
        segments: a.segments,
      }));
  }
  // fallback: one option per amplicon family of the walks (amp_id), named by its genes
  const fam = new Map();
  (Array.isArray(walks) ? walks : []).forEach((w) => {
    const key = `${w.amp_id ?? w.id}`;
    const segs = `${w.coordinates || ""}`.split(/[;,]/).map((p) => /^(?:chr)?([^:]+):(\d+)-(\d+)/.exec(p.trim())).filter(Boolean).map((m) => ({ chr: m[1], start: +m[2], end: +m[3] }));
    if (!segs.length) return;
    const genes = Array.isArray(w.genes) ? w.genes : `${w.genes || ""}`.split(/[,;\s]+/).filter(Boolean);
    const cur = fam.get(key) || { segments: [], genes: new Set() };
    cur.segments.push(...segs);
    genes.forEach((g) => cur.genes.add(g));
    fam.set(key, cur);
  });
  return [...fam.entries()].map(([k, f]) => ({
    value: `walk:${k}`,
    label: `${[...f.genes].slice(0, 3).join(", ") || "amplicon"} (${segmentsText(f.segments)})`,
    title: "from the amplicon walks",
    segments: f.segments,
  }));
}

/** Genome domains for an option's segments (merged per chromosome, padded so the boundaries show). */
export function optionDomains(option, chromoBins) {
  if (!option || !chromoBins) return [];
  const coordinates = option.segments.map((s) => `${`${s.chr}`.replace(/^chr/, "")}:${s.start}-${s.end}`).join(";");
  return ampliconRegions([{ coordinates, genes: [] }], chromoBins, { padFraction: 0.1, minPad: 50e3 }).domains;
}
