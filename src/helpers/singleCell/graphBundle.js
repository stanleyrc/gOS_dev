// Per-patient graph bundles (brief 66): <patient>/cells_bundle.json holds every cell's JaBbA graph (complex.json) in a
// lossless columnar form, so the single-cell heat map reads one file instead of one complex.json + one mutations.json
// request per cell (thousands of cells: DLP, PTA, droplet Hi-C, dATAC). Written by gos/scripts/make_sc_matrix.py.
// Format "gos-sc-graph-bundle" v1: { units: { <unit folder>: { size, mtime, g: encodedGraph } }, no_graph: [folders],
// mutations: [folders that have mutations.json] } or { parts: ["<patient>/cells_bundle.json", ...] } (relative to the
// dataset's dataPath). Pure helpers (no axios, no d3).

export const GRAPH_BUNDLE_FILE = "cells_bundle.json";
// <data>/cells_bundle_index.json: { schemaVersion: 1, units: { <unit folder>: "<patient>/cells_bundle.json" } }, so a
// per-cell complex.json the web copy omits still resolves (cell report, circos, track browser, Hi-C panel)
export const GRAPH_BUNDLE_INDEX_FILE = "cells_bundle_index.json";
export const GRAPH_BUNDLE_FORMAT = "gos-sc-graph-bundle";

/** A columnar table { t: 1, n, k: keys, c: columns (array, or { v } for a constant), a: { key: absent rows } } -> rows. */
export function decodeTable(t) {
  const n = t.n || 0;
  const rows = new Array(n);
  for (let i = 0; i < n; i += 1) rows[i] = {};
  const absent = t.a || {};
  t.k.forEach((key, j) => {
    const col = t.c[j];
    const miss = absent[key] ? new Set(absent[key]) : null;
    const constant = col && !Array.isArray(col);
    for (let i = 0; i < n; i += 1) {
      if (miss && miss.has(i)) continue;
      rows[i][key] = constant ? col.v : col[i];
    }
  });
  return rows;
}

/** An encoded graph ({ key: table | { raw } }) -> the complex.json object it was built from. */
export function decodeGraph(e) {
  const out = {};
  Object.entries(e || {}).forEach(([k, v]) => {
    out[k] = v && Object.prototype.hasOwnProperty.call(v, "raw") ? v.raw : decodeTable(v);
  });
  return out;
}

export const isGraphBundle = (b) => Boolean(b) && b.format === GRAPH_BUNDLE_FORMAT && b.version === 1;

/**
 * Merge loaded bundles (parts already fetched) into { units: Map folder -> encoded graph, noGraph: Set, mutations: Set }.
 * Units decode lazily (graphOf) so cells never drawn cost nothing beyond the parse.
 */
export function mergeBundles(bundles) {
  const units = new Map();
  const noGraph = new Set();
  const mutations = new Set();
  (bundles || []).filter(isGraphBundle).forEach((b) => {
    Object.entries(b.units || {}).forEach(([u, e]) => units.set(`${u}`, e.g));
    (b.no_graph || []).forEach((u) => noGraph.add(`${u}`));
    (b.mutations || []).forEach((u) => mutations.add(`${u}`));
  });
  return { units, noGraph, mutations, covers: (folder) => units.has(`${folder}`) || noGraph.has(`${folder}`) };
}
