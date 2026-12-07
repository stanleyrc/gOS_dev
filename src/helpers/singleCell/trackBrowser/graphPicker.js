// Graph picker of the track browser: a report (patient record / metadata.json) declares groups of genome graphs by type
// (bulk, clone WGS, pseudobulks, single cells, ...), the viewer ticks graphs, whole groups or whole types, and the picked
// graphs are stacked in the track browser. The pick is kept in the URL (?graphs=) so a link opens the same stack.
// d3-free (jest).
//
// metadata.json (patient record) of a report:
//   "graph_picker": {
//     "type_field": "graph_type",              // unit (cell record) field holding the graph type; default "graph_type"
//     "types": ["Bulk WGS", "Clone WGS", ...], // display order of the types (others follow, in natural order)
//     "default": ["t:Bulk WGS", "g:Pseudobulk", "u:<unit id>"], // pick when the link has no ?graphs=
//     "mode": "cells",                         // track browser mode the report opens in (cells = one row per graph)
//     "coverage": false,                       // coverage rows start hidden (default true)
//     "loci": [{ "label": "CDKN2A", "locus": "chr9:21,000,000-23,500,000" }] // preset loci, the first is the default
//   }
// Units are the report's cell records; their group is clone_id (as everywhere in the track browser).
// Keys: "t:<type>" a whole type, "g:<group>" a whole group, "u:<unit id>" one graph.

import { mixedNormalization, withNormalization } from "../../coverageNormalization";

export const URL_PARAM = "graphs";
export const DEFAULT_TYPE_FIELD = "graph_type";
const OTHER = "other";

const natural = (a, b) => `${a}`.localeCompare(`${b}`, undefined, { numeric: true, sensitivity: "base" });
const list = (value) =>
  (Array.isArray(value) ? value : `${value || ""}`.split(","))
    .map((s) => `${s}`.trim())
    .filter(Boolean);

/** Normalized picker config of a report, or null when the report declares none. */
export function pickerConfig(metadata) {
  const raw = metadata?.graph_picker;
  if (!raw || typeof raw !== "object") return null;
  const loci = (Array.isArray(raw.loci) ? raw.loci : [])
    .filter((l) => l && typeof l.locus === "string" && l.locus.trim())
    .map((l) => ({ label: `${l.label || l.locus}`, locus: l.locus.trim() }));
  return {
    typeField: typeof raw.type_field === "string" && raw.type_field ? raw.type_field : DEFAULT_TYPE_FIELD,
    types: list(raw.types),
    defaultPick: list(raw.default),
    mode: raw.mode === "cells" || raw.mode === "pseudobulk" ? raw.mode : null,
    coverage: raw.coverage !== false, // false: coverage rows start hidden (graphs only)
    loci,
  };
}

/** Type of a unit: its cell record's type field ("other" when empty). */
export function typeOfCell(cell, config) {
  const v = cell?.[config?.typeField || DEFAULT_TYPE_FIELD];
  return v == null || v === "" ? OTHER : `${v}`;
}

/** Rank of a type in the declared order (declared first, then natural order). */
function typeRanker(config, types) {
  const declared = config?.types || [];
  const rest = [...new Set(types)].filter((t) => !declared.includes(t)).sort(natural);
  const order = [...declared, ...rest];
  return (t) => {
    const i = order.indexOf(t);
    return i < 0 ? order.length : i;
  };
}

/**
 * Units (from unitsFromCells) in picker order: by declared type, then the order they came in (tree order, else the
 * report's default order). typeById: Map unit id -> type.
 */
export function orderUnitsByType(units, typeById, config) {
  const rank = typeRanker(config, [...typeById.values()]);
  return units
    .map((u, i) => ({ u, i, r: rank(typeById.get(u.id) ?? OTHER) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.u);
}

/**
 * Tree for a checkable tree select: type -> group -> graph. A type with a single group lists its graphs directly.
 * units: ordered units ({ id, label, group, normalization }); typeById: Map id -> type.
 * When the units differ in coverage normalization, each graph's title carries it in brackets.
 */
export function pickerTree(units, typeById, config) {
  const types = new Map();
  orderUnitsByType(units, typeById, config).forEach((u) => {
    const t = typeById.get(u.id) ?? OTHER;
    if (!types.has(t)) types.set(t, new Map());
    const g = u.group ?? t;
    const groups = types.get(t);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(u);
  });
  // graphs that differ in coverage normalization carry it in their label ("PB all cells [GC/map, no PON]")
  const mixed = mixedNormalization(units);
  const name = (u) => (u.label && `${u.label}` !== `${u.id}` ? `${u.label}` : `${u.id}`);
  const leaf = (u) => ({ title: mixed ? withNormalization(name(u), u.normalization, u.normalization_short) : name(u), value: `u:${u.id}`, key: `u:${u.id}` });
  return [...types.entries()].map(([t, groups]) => {
    const n = [...groups.values()].reduce((s, g) => s + g.length, 0);
    const children =
      groups.size === 1
        ? [...groups.values()][0].map(leaf)
        : [...groups.entries()].map(([g, us]) => ({ title: `${g} (${us.length})`, value: `g:${g}`, key: `g:${g}`, children: us.map(leaf) }));
    return { title: `${t} (${n})`, value: `t:${t}`, key: `t:${t}`, children };
  });
}

// keys are comma-separated in the URL; a comma (or %) inside a group / graph name is escaped as %2C (%25)
const escapeKey = (k) => `${k}`.replace(/%/g, "%25").replace(/,/g, "%2C");
const unescapeKey = (k) => `${k}`.replace(/%2C/gi, ",").replace(/%25/g, "%");

/** Read the pick from a URL search string (null when absent). */
export function readPick(search) {
  try {
    const v = new URLSearchParams(search).get(URL_PARAM);
    if (v == null) return null;
    // a fragment without a "t:" / "g:" / "u:" prefix after a type / group key is the rest of a name that held a comma
    // (links whose %2C was decoded on the way): "g:Cells SC28,old (ratio)" -> "g:Cells SC28, old (ratio)"
    const out = [];
    `${v}`.split(",").forEach((raw) => {
      const k = unescapeKey(raw.trim());
      if (!k) return;
      const prev = out[out.length - 1];
      if (prev && /^[tg]:/.test(prev) && !/^[tgu]:/.test(k)) out[out.length - 1] = `${prev}, ${k}`;
      else out.push(k);
    });
    return out;
  } catch (e) {
    return null;
  }
}

/** URL value of a pick ("" when empty); names containing commas survive the round trip. */
export const writePick = (keys) => (Array.isArray(keys) ? keys : list(keys)).map((k) => escapeKey(`${k}`.trim())).filter(Boolean).join(",");

/**
 * Unit ids a pick keeps, in the order of `units`. An empty pick keeps nothing; a null pick keeps every unit.
 * Keys naming unknown types / groups / units are ignored.
 */
export function pickedUnitIds(units, typeById, keys) {
  if (keys == null) return units.map((u) => u.id);
  const types = new Set();
  const groups = new Set();
  const ids = new Set();
  list(keys).forEach((k) => {
    const at = k.indexOf(":");
    const kind = at > 0 ? k.slice(0, at) : "u";
    const name = at > 0 ? k.slice(at + 1) : k;
    if (kind === "t") types.add(name);
    else if (kind === "g") groups.add(name);
    else ids.add(name);
  });
  return units
    .filter((u) => ids.has(`${u.id}`) || (u.group != null && groups.has(`${u.group}`)) || types.has(typeById.get(u.id) ?? OTHER))
    .map((u) => u.id);
}

/** Keys that still name something in this report (stale link entries dropped). */
export function validPick(units, typeById, keys) {
  const typeSet = new Set(units.map((u) => typeById.get(u.id) ?? OTHER));
  const groupSet = new Set(units.map((u) => (u.group == null ? null : `${u.group}`)).filter(Boolean));
  const idSet = new Set(units.map((u) => `${u.id}`));
  return list(keys).filter((k) => {
    if (k.startsWith("t:")) return typeSet.has(k.slice(2));
    if (k.startsWith("g:")) return groupSet.has(k.slice(2));
    if (k.startsWith("u:")) return idSet.has(k.slice(2));
    return idSet.has(k);
  });
}
