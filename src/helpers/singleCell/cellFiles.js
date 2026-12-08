// Build single-cell views from the standard per-case files of each cell
// (complex.json, mutations.json) and from datafiles.json manifest records.
import { binAt, buildBinIndex, naturalCompare, resolveChromosome, toGlobal } from "./matrix";
import { normalizeCategoryLabels } from "./snvCategoryLabels";

/* ----------------------------------------------------------------------- */
/* Manifest records                                                         */
/* ----------------------------------------------------------------------- */

/** datafiles.json `entry_type`: "patient", "cell", or null for ordinary (bulk) cases. */
export function entryType(record) {
  const raw = record?.entry_type ?? record?.entryType;
  if (raw == null) return null;
  const value = `${raw}`.trim().toLowerCase();
  return value === "patient" || value === "cell" ? value : null;
}

export const isCellRecord = (record) => entryType(record) === "cell";
export const isPatientRecord = (record) => entryType(record) === "patient";

const caseIdOf = (record) =>
  `${record?.caseReportId ?? record?.pair ?? record?.case_id ?? record?.id ?? ""}`;

/** Patient key a record belongs to: its patient_id, or (for patients) its own ID. */
export function patientKeyOf(record) {
  const pid = record?.patient_id;
  if (pid != null && `${pid}`.trim()) return `${pid}`.trim();
  return isPatientRecord(record) ? caseIdOf(record) : null;
}

/** Cell records of a patient, normalized to { cell_id, clone_id, ...record }. */
export function cellsForPatient(records = [], patientKey) {
  const seen = new Set();
  const cells = [];
  records.forEach((record) => {
    if (!isCellRecord(record) || patientKeyOf(record) !== patientKey) return;
    const id = caseIdOf(record);
    if (!id || seen.has(id)) return;
    seen.add(id);
    cells.push({
      ...record,
      cell_id: id,
      clone_id: record.clone_id == null || record.clone_id === "" ? null : `${record.clone_id}`,
    });
  });
  return cells.sort((a, b) => naturalCompare(a.cell_id, b.cell_id));
}

/** The patient record for a cell, if the manifest has one. */
export function patientRecordFor(records = [], cellRecord) {
  const key = patientKeyOf(cellRecord);
  if (!key) return null;
  return (
    records.find((r) => isPatientRecord(r) && patientKeyOf(r) === key) || null
  );
}

/** One summary row per patient record: cell counts and clone composition. */
export function cohortSummaries(records = []) {
  const cellsByPatient = new Map();
  records.forEach((r) => {
    if (!isCellRecord(r)) return;
    const key = patientKeyOf(r);
    if (!key) return;
    if (!cellsByPatient.has(key)) cellsByPatient.set(key, []);
    cellsByPatient.get(key).push(r);
  });
  return records
    .filter(isPatientRecord)
    .map((patient) => {
      const key = patientKeyOf(patient);
      const cells = cellsByPatient.get(key) || [];
      const cloneCounts = {};
      cells.forEach((c) => {
        const clone = c.clone_id == null || c.clone_id === "" ? "unassigned" : `${c.clone_id}`;
        cloneCounts[clone] = (cloneCounts[clone] || 0) + 1;
      });
      return {
        record: patient,
        caseReportId: caseIdOf(patient),
        patientKey: key,
        nCells: cells.length,
        nClones: Object.keys(cloneCounts).filter((c) => c !== "unassigned").length,
        cloneCounts,
      };
    })
    .sort((a, b) => naturalCompare(a.caseReportId, b.caseReportId));
}

/* ----------------------------------------------------------------------- */
/* Total copy number from complex.json                                      */
/* ----------------------------------------------------------------------- */

/**
 * The intervals ("nodes") of a cell's genome graph as a heatmap row:
 * { binIndex, values } where values[k] is the interval's copy number (y).
 */
export function cnRowFromGenome(genome, chromoBins) {
  const intervals = (genome?.intervals || []).filter(
    (d) =>
      (d.type == null || d.type === "interval") &&
      Number.isFinite(Number(d.y)) &&
      resolveChromosome(d.chromosome, chromoBins)
  );
  const binIndex = buildBinIndex(
    {
      chromosome: intervals.map((d) => d.chromosome),
      start: intervals.map((d) => Number(d.startPoint)),
      end: intervals.map((d) => Number(d.endPoint)),
    },
    chromoBins
  );
  const values = Float32Array.from(intervals, (d) => Number(d.y));
  return { binIndex, values };
}

/* ----------------------------------------------------------------------- */
/* Junctions from complex.json connections                                  */
/* ----------------------------------------------------------------------- */

/**
 * Breakpoints of a gGraph connection. Signs follow gGnome's JSON (and the
 * genome view, helpers/connection.js): a positive source or sink touches the
 * interval's right end (endPoint), a negative one its left end (startPoint);
 * REF edges are exported as (source +i, sink -(i+1)). Strand here is "+" at an
 * endPoint (lower-coordinate side fused, gGnome strand "-") and "-" at a
 * startPoint (upper side fused, gGnome "+").
 */
export function connectionBreakpoints(connection, intervalsById) {
  const src = intervalsById.get(Math.abs(connection.source));
  const snk = intervalsById.get(Math.abs(connection.sink));
  if (!src || !snk) return null;
  return [
    {
      chromosome: `${src.chromosome}`,
      position: connection.source > 0 ? Number(src.endPoint) : Number(src.startPoint),
      strand: connection.source > 0 ? "+" : "-",
    },
    {
      chromosome: `${snk.chromosome}`,
      position: connection.sink > 0 ? Number(snk.endPoint) : Number(snk.startPoint),
      strand: connection.sink > 0 ? "+" : "-",
    },
  ];
}

const isJunction = (c) => {
  const type = `${c?.type ?? ""}`.toUpperCase();
  return type === "ALT" || type === "";
};

/**
 * Match ALT junctions across cells by breakpoints (rounded to `tolerance` bp,
 * orientation-aware, endpoint order normalized) and collect each junction's
 * copy number (connection weight) per cell. Cells whose complex.json loaded
 * but lack a junction get 0; cells without complex.json get NaN.
 */
export function junctionsFromGenomes(cellIds, genomeByCell, chromoBins, tolerance = 1000) {
  const junctions = [];
  const byKey = new Map();
  const perCell = cellIds.map(() => new Map());

  cellIds.forEach((cellId, row) => {
    const genome = genomeByCell[cellId];
    if (!genome) return;
    const intervalsById = new Map((genome.intervals || []).map((d) => [Math.abs(d.iid), d]));
    (genome.connections || []).forEach((c) => {
      if (!isJunction(c) || c.source == null || c.sink == null) return;
      const bps = connectionBreakpoints(c, intervalsById);
      if (!bps) return;
      const g = bps.map((bp) => toGlobal(chromoBins, bp.chromosome, bp.position));
      if (!g.every(Number.isFinite)) return;
      const ordered = g[0] <= g[1] ? bps : [bps[1], bps[0]];
      const key = ordered
        .map((bp) => `${bp.chromosome}:${Math.round(bp.position / tolerance)}${bp.strand}`)
        .join("|");
      if (!byKey.has(key)) {
        byKey.set(key, junctions.length);
        junctions.push({
          id: `${ordered[0].chromosome}:${ordered[0].position}${ordered[0].strand}|${ordered[1].chromosome}:${ordered[1].position}${ordered[1].strand}`,
          index: junctions.length,
          chromosome1: ordered[0].chromosome,
          position1: ordered[0].position,
          strand1: ordered[0].strand,
          chromosome2: ordered[1].chromosome,
          position2: ordered[1].position,
          strand2: ordered[1].strand,
          class: c.title || null,
          global1: Math.min(g[0], g[1]),
          global2: Math.max(g[0], g[1]),
        });
      }
      const k = byKey.get(key);
      const weight = Number(c.weight);
      const value = Number.isFinite(weight) ? weight : 1;
      perCell[row].set(k, Math.max(perCell[row].get(k) || 0, value));
    });
  });

  let maxCn = 0;
  const cn = cellIds.map((cellId, row) => {
    const out = new Float32Array(junctions.length);
    const loaded = Boolean(genomeByCell[cellId]);
    for (let k = 0; k < junctions.length; k += 1) {
      out[k] = loaded ? perCell[row].get(k) || 0 : NaN;
      if (out[k] > maxCn) maxCn = out[k];
    }
    return out;
  });
  return { cells: [...cellIds], junctions, cn, maxCn };
}

/* ----------------------------------------------------------------------- */
/* SNVs from mutations.json                                                 */
/* ----------------------------------------------------------------------- */

/** "Type: x; Gene: y; VAF: 0.5; " -> { Type: "x", Gene: "y", VAF: "0.5" } */
export function parseAnnotation(annotation) {
  const out = {};
  `${annotation ?? ""}`.split(";").forEach((part) => {
    const at = part.indexOf(":");
    if (at < 0) return;
    const key = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    if (key) out[key] = value;
  });
  return out;
}

const numberOrNaN = (v) => (v == null || v === "" ? NaN : Number(v));

/**
 * Union of annotated SNVs/indels across cells. Status per cell: 1 when the
 * cell's mutations.json lists the variant with alt reads, 0 when the cell's
 * file loaded but the variant was not called there (or alt count is 0),
 * -1 when the cell has no mutations.json.
 */
export function snvFromMutations(cellIds, mutationsByCell, chromoBins) {
  const variants = [];
  const byKey = new Map();
  const calls = cellIds.map(() => new Map());

  cellIds.forEach((cellId, row) => {
    const data = mutationsByCell[cellId];
    if (!data) return;
    (data.intervals || []).forEach((d) => {
      const a = parseAnnotation(d.annotation);
      const change = a.Genomic_variant || a.Variant || "";
      const key = `${d.chromosome}:${d.startPoint}:${change}`;
      if (!byKey.has(key)) {
        byKey.set(key, variants.length);
        variants.push({
          id: key,
          index: variants.length,
          chromosome: `${d.chromosome}`,
          position: Number(d.startPoint),
          gene: a.Gene || null,
          annotation: [a.Type, a.Protein_variant || a.Variant].filter(Boolean).join(" ") || null,
          global: toGlobal(chromoBins, d.chromosome, d.startPoint),
        });
      }
      calls[row].set(byKey.get(key), {
        alt: numberOrNaN(a.Alt_count),
        ref: numberOrNaN(a.Ref_count),
      });
    });
  });

  const n = variants.length;
  const status = [];
  const alt = [];
  const depth = [];
  cellIds.forEach((cellId, row) => {
    const loaded = Boolean(mutationsByCell[cellId]);
    const s = new Int8Array(n).fill(loaded ? 0 : -1);
    const a = new Float32Array(n).fill(NaN);
    const dp = new Float32Array(n).fill(NaN);
    calls[row].forEach(({ alt: x, ref }, k) => {
      s[k] = Number.isFinite(x) && x <= 0 ? 0 : 1;
      a[k] = x;
      dp[k] = Number.isFinite(x) && Number.isFinite(ref) ? x + ref : NaN;
    });
    status.push(s);
    alt.push(a);
    depth.push(dp);
  });
  return { cells: [...cellIds], variants, status, alt, depth };
}

/**
 * Consensus total copy number of several cells: the median state on a
 * regular per-chromosome grid (`step` bp). Used when a patient folder has no
 * pseudobulk complex.json of its own.
 */
export function medianCnRow(rows, chromoBins, step = 1e6) {
  const present = rows.filter(Boolean);
  const chromosome = [];
  const start = [];
  const end = [];
  Object.keys(chromoBins).forEach((chr) => {
    const c = chromoBins[chr];
    for (let s = c.startPoint; s <= c.endPoint; s += step) {
      chromosome.push(chr);
      start.push(s);
      end.push(Math.min(c.endPoint, s + step - 1));
    }
  });
  const binIndex = buildBinIndex({ chromosome, start, end }, chromoBins);
  const values = new Float32Array(binIndex.n).fill(NaN);
  const scratch = [];
  for (let b = 0; b < binIndex.n; b += 1) {
    const g = (binIndex.gStart[b] + binIndex.gEnd[b]) / 2;
    scratch.length = 0;
    present.forEach((row) => {
      const k = binAt(row.binIndex, g);
      if (k >= 0 && Number.isFinite(row.values[k])) scratch.push(row.values[k]);
    });
    if (scratch.length) {
      scratch.sort((x, y) => x - y);
      const m = scratch.length >> 1;
      values[b] = scratch.length % 2 ? scratch[m] : (scratch[m - 1] + scratch[m]) / 2;
    }
  }
  return { binIndex, values };
}

/* ----------------------------------------------------------------------- */
/* Allelic (major / minor) copy number from allelic.json                    */
/* ----------------------------------------------------------------------- */

/**
 * allelic.json as heatmap rows: { binIndex, major, minor }. Intervals may
 * carry explicit majorCn/minorCn; otherwise each locus has two `y`
 * observations (one per allele, colours are only drawing hints), and the
 * larger is the major allele. A locus without a complete pair is missing.
 */
export function allelicRowFromAllelic(allelic, chromoBins) {
  const loci = new Map();
  (allelic?.intervals || []).forEach((d) => {
    if (d.type != null && d.type !== "interval") return;
    if (!resolveChromosome(d.chromosome, chromoBins)) return;
    const key = `${d.chromosome}:${d.startPoint}:${d.endPoint}`;
    if (!loci.has(key)) loci.set(key, { d, values: [], major: null, minor: null });
    const locus = loci.get(key);
    if (d.majorCn != null || d.minorCn != null) {
      locus.major = Number(d.majorCn);
      locus.minor = Number(d.minorCn);
    } else {
      locus.values.push(Number(d.y));
    }
  });
  const list = [...loci.values()].map((l) => {
    if (l.major == null && l.values.length === 2 && l.values.every(Number.isFinite)) {
      l.major = Math.max(...l.values);
      l.minor = Math.min(...l.values);
    }
    return l;
  });
  const binIndex = buildBinIndex(
    {
      chromosome: list.map((l) => l.d.chromosome),
      start: list.map((l) => Number(l.d.startPoint)),
      end: list.map((l) => Number(l.d.endPoint)),
    },
    chromoBins
  );
  const value = (v) => (v == null || !Number.isFinite(v) ? NaN : v);
  return {
    binIndex,
    major: Float32Array.from(list, (l) => value(l.major)),
    minor: Float32Array.from(list, (l) => value(l.minor)),
  };
}

/* ----------------------------------------------------------------------- */
/* Patient-level SNV matrix (pgv sparse format)                             */
/* ----------------------------------------------------------------------- */

/** "chr1_18258813_G_A" or "1:18258813:G>A" -> { chromosome, position, ref, alt }. */
export function parseVariantId(id) {
  const s = `${id ?? ""}`;
  let m = s.match(/^([^_:]+)[_:](\d+)[_:]([A-Za-z*-]+)[_>:]([A-Za-z*-]+)$/);
  if (m) return { chromosome: m[1].replace(/^chr/i, ""), position: Number(m[2]), ref: m[3], alt: m[4] };
  m = s.match(/^([^_:]+)[_:](\d+)/);
  return m ? { chromosome: m[1].replace(/^chr/i, ""), position: Number(m[2]), ref: "", alt: "" } : null;
}

/**
 * Variant records of an SNV site list (snv_matrix.json `variants`, or the
 * decoded columns of a columnar site table): parsed position, annotation,
 * tree placement and QC fields. Duplicate / unparsable ids are dropped;
 * bySourceIndex maps the input index to the kept record.
 */
export function snvVariantRecords(variantsIn, chromoBins) {
  const variants = [];
  const byId = new Map();
  const bySourceIndex = new Map();
  (variantsIn || []).forEach((v, sourceIndex) => {
    const id = `${v.id ?? v.variantId ?? ""}`;
    const parsed = parseVariantId(id);
    if (!id || !parsed || byId.has(id)) return;
    byId.set(id, variants.length);
    bySourceIndex.set(sourceIndex, variants.length);
    variants.push({
      id,
      index: variants.length,
      chromosome: parsed.chromosome,
      position: parsed.position,
      ref: parsed.ref,
      alt: parsed.alt,
      gene: v.gene || v.Gene || null,
      annotation: v.annotation || (parsed.ref ? `${parsed.ref}>${parsed.alt}` : null),
      global: toGlobal(chromoBins, parsed.chromosome, parsed.position),
      // Where the site sits on the tree (written by skilift build_gos_sc_dataset):
      // truncal / subclonal / private / outside_tumor / unmapped, and whether
      // it was one of the sites CellPhy built the tree from.
      category: v.category ?? null,
      cellphyInput: v.cellphy_input ?? null,
      // SnpEff + OncoKB annotation and SBS96 context (gos_sc_upload.R drivers / signatures)
      consequence: v.consequence ?? null,
      protein: v.protein ?? null,
      oncogenic: v.oncogenic ?? null,
      oncokbLevel: v.oncokb_level ?? null,
      driver: v.driver === true,
      context: v.context ?? null,
      node: v.node ?? null,
      cladeCells: v.clade_cells ?? null,
      mapConfidence: v.map_confidence ?? null,
      anchor: v.anchor ?? null,
      altCells: v.alt_cells ?? null,
      // fit of the alt calls to the mapped clade (gos_sc_upload.R map step)
      cladeScore: v.clade_score ?? null,
      sumLogodds: v.sum_logodds ?? null, // site QC score, when exported
      qcNAlt: v.n_alt ?? null,
      qcNCov: v.n_cov ?? null,
      qcFracInformative: v.frac_informative ?? null,
      qcPooledVaf: v.pooled_alt_vaf ?? null,
      qcCohQ: v.coh_q ?? null,
      altInClade: v.alt_in_clade ?? null,
      refInClade: v.ref_in_clade ?? null,
      altOutsideClade: v.alt_outside_clade ?? null,
      refOutsideClade: v.ref_outside_clade ?? null,
      // CN-aware mapping (cn_mapped_snvs.sites.json): a site in a copy-number-altered region placed on the
      // current tree, not a tree-building site
      ...(v.cn_mapped
        ? {
            cnMapped: true,
            cnStatus: v.status ?? null,
            posterior: v.posterior ?? null,
            confidence: v.confidence ?? null,
            multiplicity: v.multiplicity ?? null,
            lostIn: v.lost_in || "",
            lostAnchors: v.lost_anchors || "",
            lostCells: v.lost_cells ?? null,
            modalCn: v.modal_cn ?? null,
            cnCounts: v.cn_counts || "",
            dIid: v.d_iid ?? null,
            normalReads: v.normal_reads ?? null,
            altMapq: v.alt_mapq_mean ?? null,
          }
        : {}),
    });
  });
  return { variants, byId, bySourceIndex };
}

/**
 * Build the SNV matrix from a patient's snv_matrix.json, in pgv's sparse
 * format: { variants: [{ id, gene? }], cells: { cellId: [{ variantId, refCount,
 * altCount, vaf }] } }. Unlike per-cell mutations.json it records reads at
 * sites where the variant was not called, so depth and VAF are known there.
 * Status per cell: 1 alt reads, 0 reads but no alt, -1 no reads or no entry.
 * Variant order in the file is kept as `index` (the "catalog" order).
 * Entries may also be compact [variantIndex, refCount, altCount] triples,
 * indexing the file's `variants` array (about 6x smaller than objects).
 */
export function snvFromSparse(sparse, cellIds, chromoBins) {
  const { variants, byId, bySourceIndex } = snvVariantRecords(sparse?.variants, chromoBins);
  const n = variants.length;
  const cellsIn = sparse?.cells || {};
  const status = [];
  const alt = [];
  const depth = [];
  const gt = [];
  let hasGt = false;
  const pl = [];
  let hasPl = false;
  cellIds.forEach((cellId) => {
    const s = new Int8Array(n).fill(-1);
    const a = new Float32Array(n).fill(NaN);
    const dp = new Float32Array(n).fill(NaN);
    const g = new Int8Array(n).fill(-1); // PL genotype call: 1 alt, 0 ref, -1 no call
    const pb = new Uint8Array(n); // PL confidence byte (5th element): 1..250 = 1 + round(249 P(ALT)), 255 flat PL, 0 none
    (cellsIn[cellId] || []).forEach((o) => {
      const compact = Array.isArray(o);
      const k = compact ? bySourceIndex.get(o[0]) : byId.get(`${o.variantId ?? o.id ?? ""}`);
      if (k == null) return;
      const x = compact ? o[2] : o.altCount;
      const r = compact ? o[1] : o.refCount;
      const call = compact ? o[3] : o.gt;
      if (call === 0 || call === 1) {
        g[k] = call;
        hasGt = true;
      }
      const plb = compact ? o[4] : o.pl;
      if (Number.isInteger(plb) && plb >= 1 && plb <= 255) {
        pb[k] = plb;
        hasPl = true;
      }
      if (x == null || r == null || !Number.isFinite(x) || !Number.isFinite(r)) return;
      a[k] = x;
      dp[k] = x + r;
      s[k] = x > 0 ? 1 : x + r > 0 ? 0 : -1;
    });
    status.push(s);
    gt.push(g);
    pl.push(pb);
    alt.push(a);
    depth.push(dp);
  });
  return { cells: [...cellIds], variants, status, alt, depth, gt: hasGt ? gt : null, pl: hasPl ? pl : null, source: "matrix", categoryLabels: normalizeCategoryLabels(sparse?.categoryLabels) };
}

/**
 * Cohort totals counted by patient, not by report: a dataset may list several reports (graph versions) of one patient.
 * Cells come from one report per patient: the canonical one (record.canonical === true), else the report named after
 * the patient, else the one with most cells. Returns { patients, cells, reports, perPatient: [{ patient, caseReportId,
 * nCells, canonical }] } (perPatient sorted by patient).
 */
export function cohortScope(summaries = []) {
  const by = new Map();
  summaries.forEach((s) => {
    const p = `${s?.record?.patient || s?.caseReportId || ""}`;
    if (!p) return;
    if (!by.has(p)) by.set(p, []);
    by.get(p).push(s);
  });
  const rank = (s, p) => [s.record?.canonical === true ? 1 : 0, `${s.caseReportId}` === p ? 1 : 0, s.nCells || 0];
  const better = (a, b, p) => {
    const ra = rank(a, p);
    const rb = rank(b, p);
    for (let i = 0; i < ra.length; i += 1) if (ra[i] !== rb[i]) return ra[i] > rb[i];
    return naturalCompare(a.caseReportId, b.caseReportId) < 0;
  };
  const perPatient = [...by.entries()]
    .map(([patient, list]) => {
      const pick = list.reduce((best, s) => (better(s, best, patient) ? s : best), list[0]);
      return { patient, caseReportId: pick.caseReportId, nCells: pick.nCells || 0, canonical: pick.record?.canonical === true };
    })
    .sort((a, b) => naturalCompare(a.patient, b.patient));
  return { patients: perPatient.length, cells: perPatient.reduce((s, r) => s + r.nCells, 0), reports: summaries.length, perPatient };
}
