/* global DecompressionStream */
// File loading for single-cell patients. Patients and cells are ordinary
// case folders under the dataset's dataPath; these helpers distinguish
// "missing" (404 or the dev server's HTML fallback) from real errors.
import axios from "axios";
import { tableFromIPC } from "apache-arrow";
import {
  isMissingDataError,
  isMissingDataResponse,
} from "../../helpers/dataAvailability";
import { allelicToGenome, dataToGenome } from "../../helpers/utility";
import { SC_FETCHED_TRACKS } from "./actions";
import { hetBlocksToGraph } from "../../helpers/singleCell/hetTracks";
import { parseRnaSummary, readMatrixBuffers } from "../../helpers/singleCell/staticRna";
import { dataRootOf, gunzipText, gzEntry } from "../../helpers/singleCell/gzIndex";
import { gzIndexFor, sourceFresh, tryGzArrayBuffer } from "../../helpers/gzFetch";
import { resolveUnitFolder } from "../../helpers/singleCell/unitSource";
import { GRAPH_BUNDLE_FILE, GRAPH_BUNDLE_INDEX_FILE, decodeGraph, isGraphBundle, mergeBundles } from "../../helpers/singleCell/graphBundle";

// a combined report's cells (records with source_unit) read their source unit's files
export const casePath = (dataset, caseReportId, filename) =>
  `${dataset.dataPath}${resolveUnitFolder(caseReportId)}/${filename}`;

/** signature_versions.json of a patient; the URL parameter sigdata=<prefix> redirects it to <prefix><patient>/ (preview of staged files). */
export function signatureVersionsPath(dataset, caseReportId) {
  let prefix = null;
  try {
    prefix = new URLSearchParams(window.location.search).get("sigdata");
  } catch (e) {
    prefix = null;
  }
  return prefix ? `${prefix}${caseReportId}/signature_versions.json` : casePath(dataset, caseReportId, "signature_versions.json");
}

// gz_index.json lookups, freshness HEADs and binary .gz reads live in helpers/gzFetch (shared with loadArrowTable, brief 76)

/**
 * The text of path.gz gunzipped in the browser, or null. Only used when gz_index.json lists the file AND its
 * source file is unchanged since the .gz was built (HEAD size + mtime): a stale .gz is never read.
 * Returns { skip: true } for a derived file (snv_variants.json) whose source changed: it must not be read at all.
 */
async function getGzText(path, cancelToken) {
  const index = await gzIndexFor(path);
  const entry = gzEntry(index, path);
  if (!entry) return null;
  if (!(await sourceFresh(path, entry))) return entry.derived ? { skip: true } : null;
  try {
    const response = await axios.get(`${path}.gz`, { cancelToken, responseType: "arraybuffer" });
    return await gunzipText(response.data);
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    return entry.derived ? { skip: true } : null;
  }
}

export { tryGzArrayBuffer };

/** A JSON file through its fresh .gz sibling (gz_index.json), parsed, or null (no .gz, stale, unreadable). */
export async function tryGzJson(path, cancelToken) {
  try {
    const text = await getGzText(path, cancelToken);
    if (!text || text.skip) return null;
    return JSON.parse(text);
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    return null;
  }
}

/* ---- per-cell graphs served from the bundles (brief 66): web copies may omit <unit>/complex.json ---- */
// encoded graphs of every bundle loaded this session, keyed `${data root}|${unit}`; bundle loads by URL; unit indexes by root
const bundleGraphs = new Map();
const bundleLoads = new Map();
const unitIndexes = new Map();
const COMPLEX_RE = /^(.*?\/data\/|data\/)(.+)\/complex\.json$/;

function registerBundleUnits(root, bundle) {
  Object.entries(bundle?.units || {}).forEach(([u, e]) => bundleGraphs.set(`${root}|${u}`, e.g));
}

function loadBundleFile(url, cancelToken) {
  if (!bundleLoads.has(url)) {
    bundleLoads.set(
      url,
      tryGet(url, { cancelToken }).then((r) => {
        if (r.status === "ok" && isGraphBundle(r.data)) registerBundleUnits(dataRootOf(url), r.data);
        else bundleLoads.delete(url);
        return r;
      })
    );
  }
  return bundleLoads.get(url);
}

/** <root>/<unit>/complex.json from a loaded bundle, else via <root>cells_bundle_index.json ({ units: { unit: bundle path } }). */
async function graphFromBundles(path, cancelToken) {
  const m = COMPLEX_RE.exec(`${path}`.split(/[?#]/)[0]);
  if (!m) return null;
  const [, root, unit] = m;
  const key = `${root}|${unit}`;
  if (!bundleGraphs.has(key)) {
    if (!unitIndexes.has(root)) {
      unitIndexes.set(root, tryGet(`${root}${GRAPH_BUNDLE_INDEX_FILE}`).then((r) => (r.status === "ok" && r.data?.units ? r.data.units : {})));
    }
    const units = await unitIndexes.get(root);
    if (!units[unit]) return null;
    await loadBundleFile(`${root}${units[unit]}`, cancelToken);
  }
  const enc = bundleGraphs.get(key);
  return enc ? decodeGraph(enc) : null;
}

/** GET a file: resolves to { status: "ok", data } | { status: "missing" } | { status: "error", error }. */
export async function tryGet(path, { cancelToken, responseType = "json" } = {}) {
  const isGraph = responseType === "json" && COMPLEX_RE.test(`${path}`.split(/[?#]/)[0]);
  if (isGraph) {
    const root = COMPLEX_RE.exec(`${path}`.split(/[?#]/)[0]);
    const enc = bundleGraphs.get(`${root[1]}|${root[2]}`);
    if (enc) return { status: "ok", data: decodeGraph(enc), fromBundle: true };
    const r = await tryGetFile(path, { cancelToken, responseType });
    if (r.status !== "missing") return r;
    const g = await graphFromBundles(path, cancelToken).catch((e) => {
      if (axios.isCancel(e)) throw e;
      return null;
    });
    return g ? { status: "ok", data: g, fromBundle: true } : r;
  }
  return tryGetFile(path, { cancelToken, responseType });
}

async function tryGetFile(path, { cancelToken, responseType = "json" } = {}) {
  try {
    if (responseType === "json" || responseType === "text") {
      const text = await getGzText(path, cancelToken);
      if (text && text.skip) return { status: "missing" }; // derived file out of date: callers fall back to the source
      if (text !== null) {
        if (responseType === "text") return { status: "ok", data: text };
        try {
          return { status: "ok", data: JSON.parse(text) };
        } catch (parseError) {
          // unreadable .gz: use the plain file
        }
      }
    }
    if (responseType === "arraybuffer") {
      // brief 76: a fresh <file>.gz listed in gz_index.json (e.g. a 32 MB 1 kb coverage.arrow -> 13 MB)
      const buf = await tryGzArrayBuffer(path, dataRootOf(path), cancelToken);
      if (buf) return { status: "ok", data: buf };
    }
    const response = await axios.get(path, {
      cancelToken,
      responseType,
      ...(responseType === "text" ? { transformResponse: [(d) => d] } : {}),
    });
    if (isMissingDataResponse(response)) return { status: "missing" };
    if (responseType === "text" && `${response.data}`.trim().startsWith("<")) {
      return { status: "missing" };
    }
    return { status: "ok", data: response.data };
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    if (isMissingDataError(error)) return { status: "missing" };
    return { status: "error", error };
  }
}

/**
 * The patient's graph bundle (<patient>/cells_bundle.json, brief 66; its parts in parallel), merged, or null when the
 * report has none. Read through tryGet, so a fresh .gz listed in gz_index.json is used.
 */
export async function loadGraphBundle(dataset, patientId, cancelToken) {
  const top = await loadBundleFile(`${dataset.dataPath}${patientId}/${GRAPH_BUNDLE_FILE}`, cancelToken);
  if (top.status !== "ok" || !isGraphBundle(top.data)) return null;
  const parts = Array.isArray(top.data.parts) ? top.data.parts : [];
  const loaded = parts.length ? await Promise.all(parts.map((p) => loadBundleFile(`${dataset.dataPath}${p}`, cancelToken))) : [];
  const merged = mergeBundles([top.data, ...loaded.filter((r) => r.status === "ok").map((r) => r.data)]);
  // brief 74: cell groups with pseudobulk graphs (the report's own bundle declares them)
  // brief 95: + alternative groupings and the card's two reports (card_views)
  const extra = { groupings: top.data.groupings, card_views: top.data.card_views };
  return Array.isArray(top.data.groups) ? { ...merged, groups: top.data.groups, row_order: top.data.row_order, ...extra } : { ...merged, ...extra };
}

/** A cell's heat-map files from the bundle: { cellId, genome, mutations, fromBundle }, or null when the bundle lacks it. */
export function cellFilesFromBundle(bundle, cellId) {
  if (!bundle) return null;
  const folder = `${resolveUnitFolder(cellId)}`;
  if (!bundle.covers(folder) || bundle.mutations.has(folder)) return null; // cells with mutations.json load as before
  const enc = bundle.units.get(folder);
  return { cellId, genome: enc ? decodeGraph(enc) : null, mutations: null, genomeError: null, fromBundle: true };
}

/** The two files every cell contributes to the patient heatmaps. */
export async function loadCellHeatmapFiles(dataset, cellId, cancelToken) {
  const [genome, mutations] = await Promise.all([
    tryGet(casePath(dataset, cellId, "complex.json"), { cancelToken }),
    tryGet(casePath(dataset, cellId, "mutations.json"), { cancelToken }),
  ]);
  return {
    cellId,
    genome: genome.status === "ok" ? genome.data : null,
    mutations: mutations.status === "ok" ? mutations.data : null,
    genomeError: genome.status === "error" ? genome.error : null,
  };
}

/**
 * Coverage-style Arrow file (columns x, y, color) as ScatterPlotPanel inputs.
 * y is converted to copy number with slope/intercept when both are given,
 * exactly as the bulk coverage and het-SNP tracks do. inCn: the column is already copy number
 * (coverage.arrow's y is the exporter's foregroundabs), so slope / intercept are not applied again.
 */
export function arrowScatter(buffer, slope, intercept, inCn = false) {
  const table = tableFromIPC(buffer);
  const counts = Array.from(table.getChild("y").toArray());
  const hasFit = inCn || (Number.isFinite(slope) && Number.isFinite(intercept));
  const dataPointsX = Array.from(table.getChild("x").toArray());
  // brief 82: preallocated, one pass, the same values as splitFloat64 per point without a [hi, lo] array per point
  // (a 1 kb pseudobulk coverage has ~2.6 M points)
  const n = dataPointsX.length;
  const dataPointsXHigh = new Array(n);
  const dataPointsXLow = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const v = dataPointsX[i];
    const hi = Math.fround(v);
    dataPointsXHigh[i] = hi;
    dataPointsXLow[i] = v - hi;
  }
  return {
    dataPointsX,
    dataPointsXHigh,
    dataPointsXLow,
    dataPointsY1: hasFit && !inCn ? counts.map((d) => d * slope + intercept) : counts,
    dataPointsY2: counts,
    dataPointsColor: Array.from(table.getChild("color").toArray()),
    hasFit,
  };
}

const rnaSummaryCache = new Map();
/** A patient's rna/cells.json + genes.tsv parsed (null when the patient has no RNA), fetched once. */
export async function loadRnaSummary(dataset, patientId) {
  const key = `${dataset.dataPath}${patientId}`;
  if (!rnaSummaryCache.has(key)) {
    const promise = Promise.all([
      tryGet(casePath(dataset, patientId, "rna/cells.json")),
      tryGet(casePath(dataset, patientId, "rna/genes.tsv"), { responseType: "text" }),
    ]).then(([cells, genes]) => (cells.status === "ok" && genes.status === "ok" ? parseRnaSummary(cells.data, genes.data) : null));
    promise.catch(() => rnaSummaryCache.delete(key));
    rnaSummaryCache.set(key, promise);
  }
  return rnaSummaryCache.get(key);
}

const umap3dCache = new Map();
/** A patient's rna/umap3d.json: { status: "ok", data } | { status: "missing" } | { status: "error" }, fetched once. */
export function loadUmap3d(dataset, patientId) {
  const key = `${dataset.dataPath}${patientId}`;
  if (!umap3dCache.has(key)) {
    const promise = tryGet(casePath(dataset, patientId, "rna/umap3d.json"));
    promise.then((r) => r.status === "error" && umap3dCache.delete(key), () => umap3dCache.delete(key));
    umap3dCache.set(key, promise);
  }
  return umap3dCache.get(key);
}

const rnaMatrixCache = new Map();
/** A patient's rna/ expression matrix (about 6 MB for hundreds of cells), fetched once. */
export async function loadRnaMatrix(dataset, patientId) {
  const key = `${dataset.dataPath}${patientId}`;
  if (!rnaMatrixCache.has(key)) {
    const get = (name) =>
      axios
        .get(casePath(dataset, patientId, `rna/${name}`), { responseType: "arraybuffer" })
        .then((r) => r.data);
    const promise = Promise.all([
      get("matrix.indptr.i32"),
      get("matrix.indices.i32"),
      get("matrix.data.f32"),
    ]).then(([indptr, indices, data]) => readMatrixBuffers(indptr, indices, data));
    promise.catch(() => rnaMatrixCache.delete(key));
    rnaMatrixCache.set(key, promise);
  }
  return rnaMatrixCache.get(key);
}

// brief 82: User Timing entries (performance.getEntriesByType("measure"), "sc-track fetch|decode <unit>/<track>") so
// load checks can split network from decode time; no-ops where the API is missing
const perfNow = () => (typeof performance !== "undefined" && performance.now ? performance.now() : 0);
function perfMeasure(name, start) {
  try {
    if (typeof performance !== "undefined" && performance.measure) performance.measure(name, { start, end: performance.now() });
  } catch (e) {
    // old browsers / jsdom
  }
}

const trackCache = new Map();
/**
 * One track of one cell, converted for the plots, outside the saga (cohort
 * views where the patient is not the open case). track: total | coverage |
 * allelic | hetsnps | mutations. Resolves { status: "ok" | "missing" | "error", data?, error? }.
 */
export async function loadCellTrack(dataset, cellId, track, chromoBins) {
  const key = `${dataset.id}/${cellId}/${track}`;
  if (!trackCache.has(key)) {
    const promise = (async () => {
      const filename = track === "total" ? "complex.json" : track === "mutations" ? "mutations.json" : SC_FETCHED_TRACKS[track];
      if (!filename) return { status: "missing" };
      const arrow = filename.endsWith(".arrow");
      const t0 = perfNow();
      const res = await tryGet(casePath(dataset, cellId, filename), { responseType: arrow ? "arraybuffer" : "json" });
      perfMeasure(`sc-track fetch ${cellId}/${track}`, t0);
      if (res.status !== "ok") return res;
      if (track === "total" || track === "mutations") return { status: "ok", data: res.data || { settings: {}, intervals: [], connections: [] } };
      if (arrow) {
        const meta = await tryGet(casePath(dataset, cellId, "metadata.json"));
        const record = meta.status === "ok" ? (Array.isArray(meta.data) ? meta.data[0] : meta.data) || {} : {};
        const [slope, intercept] = track === "coverage" ? [record.cov_slope, record.cov_intercept] : [record.hets_slope, record.hets_intercept];
        const t1 = perfNow();
        const data = arrowScatter(res.data, Number(slope), Number(intercept), track === "coverage");
        perfMeasure(`sc-track decode ${cellId}/${track} n=${data.dataPointsX.length} bytes=${res.data.byteLength}`, t1);
        return { status: "ok", data };
      }
      if (track === "hetblocks") return { status: "ok", data: dataToGenome(hetBlocksToGraph(res.data), chromoBins) };
      return { status: "ok", data: dataToGenome(allelicToGenome(res.data || { settings: {}, intervals: [], connections: [] }), chromoBins) };
    })().catch((error) => ({ status: "error", error }));
    if (trackCache.size > 400) trackCache.clear();
    trackCache.set(key, promise);
  }
  return trackCache.get(key);
}
