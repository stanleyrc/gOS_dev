import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Segmented, Select, Space, Spin, Switch, Table, Tooltip, Typography } from "antd";
import { casePath, tryGet } from "../../../redux/singleCell/loaders";
import { leafNames, parseNewick } from "../../../helpers/singleCell/newick";
import { GBM_GENES } from "../../../helpers/singleCell/geneInfo";
import { genesInside } from "../../../helpers/singleCell/geneSpans";
import { CLADE_PALETTE } from "../../../helpers/singleCell/cladesFinal";
import { INK } from "../../../helpers/singleCell/plotTheme";
import { getOpenInNewTab } from "../../../helpers/singleCell/openInNewTab";
import useContainerWidth from "../useContainerWidth";
import useGeneSpans from "./useGeneSpans";
import { rowOpenable } from "../../../helpers/singleCell/walksIndex";
import { axisPos, carrierStats, cladeRuns, cnTicks, copiesTextColor, coCarriage, concatRegions, copiesColor, copiesIndex, fmtMb, genesInRegions, genomicAt, idKey, laneLayout, orderCells, panWindow, regionTicks, stackColors, stackWalk, walkFileOf, zoomWindow } from "../../../helpers/singleCell/walksStacked";

const { Text } = Typography;

const LABEL_W = 200;
const LANE_H = 38;
const BAR = 12;
const ARROW = 6;
const TOP = 34; // region labels + axis
const GENE_H = 30;
const CELL_ROW = 16;
const HEAT_LABEL_W = 380; // walk name + carrier summary beside each heat-map row
const NUM_CELL_W = 22; // cell width when copy numbers are printed in the squares
const ZERO_FILL = "#ffffff"; // measured, 0 copies
const NOT_MEASURED = "#a8a8a8"; // walk not measured in the cell
const GAP_FILL = "#e3e3e3"; // row background, visible between squares
const CLADE_BAR = 10;

// one fetch per file per page load
const fileCache = new Map();
function cached(path, responseType = "json") {
  if (!fileCache.has(path)) {
    const p = tryGet(path, { responseType })
      .then((r) => (r.status === "ok" && r.data != null ? r.data : null))
      .catch(() => null);
    fileCache.set(path, p);
  }
  return fileCache.get(path);
}

/** A report's walk file, clades_final.json and tree leaf order (paper tree of clades_final.json, else tree.nwk). */
async function loadReport(dataset, report, files) {
  const walkDocs = {};
  await Promise.all(files.map(async (f) => {
    walkDocs[f] = await cached(casePath(dataset, report, f));
  }));
  const clades = await cached(casePath(dataset, report, "clades_final.json"));
  const cladesOk = clades && clades.cells && typeof clades.cells === "object" ? clades : null;
  let leaves = null;
  let treeName = null;
  const tryTree = async (file, name) => {
    const txt = await cached(casePath(dataset, report, file), "text");
    if (typeof txt !== "string" || !txt.trim()) return false;
    try {
      leaves = leafNames(parseNewick(txt.trim()));
      treeName = name;
      return true;
    } catch (e) {
      return false;
    }
  };
  if (!(cladesOk?.tree?.file && (await tryTree(cladesOk.tree.file, cladesOk.tree.short_label || cladesOk.tree.name)))) await tryTree("tree.nwk", "pipeline tree (tree.nwk)");
  return { walkDocs, clades: cladesOk, leaves, treeName };
}

/** Per-report data for the selected rows: { status, byReport: { report: loadReport result } }. */
function useStackData(dataset, rows) {
  const need = useMemo(() => {
    const m = {};
    rows.forEach((r) => {
      const f = walkFileOf(r.walk_set);
      if (!r.report || !f || !rowOpenable(r)) return;
      if (!m[r.report]) m[r.report] = new Set();
      m[r.report].add(f);
    });
    return Object.entries(m).map(([report, s]) => [report, [...s].sort()]);
  }, [rows]);
  const sig = JSON.stringify(need);
  const [state, setState] = useState({ status: "loading", byReport: {} });
  useEffect(() => {
    if (!dataset) {
      setState({ status: "none", byReport: {} });
      return undefined;
    }
    let active = true;
    setState((s) => ({ ...s, status: "loading" }));
    Promise.all(need.map(([report, files]) => loadReport(dataset, report, files).then((d) => [report, d]))).then((list) => {
      if (active) setState({ status: "ok", byReport: Object.fromEntries(list) });
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, sig]);
  return state;
}

/** PGV-style oriented interval: a box with an arrow head on the strand side (plain box when narrow). */
function intervalPoints(x, y, w, h, strand) {
  if (w <= ARROW * 1.5) return [x, y, x + w, y, x + w, y + h, x, y + h];
  if (strand === "-") return [x, y + h / 2, x + ARROW, y + h, x + w, y + h, x + w, y, x + ARROW, y];
  return [x, y, x + w - ARROW, y, x + w, y + h / 2, x + w - ARROW, y + h, x, y + h];
}

/** Chevron marks inside a bar (every ~16 px), pointing along the strand. */
function chevronPath(x, y, w, h, strand, clipLo = -Infinity, clipHi = Infinity) {
  if (w < 22) return "";
  const step = 16;
  const d = [];
  const k = h * 0.28;
  // only the visible part (a zoomed-in segment can be far wider than the plot)
  const from = Math.max(x + 10, x + 10 + Math.ceil((clipLo - x - 10) / step) * step);
  const to = Math.min(x + w - 10, clipHi);
  for (let cx = from; cx < to; cx += step) {
    d.push(strand === "-" ? `M${cx + k},${y + 2.5} L${cx - k},${y + h / 2} L${cx + k},${y + h - 2.5}` : `M${cx - k},${y + 2.5} L${cx + k},${y + h / 2} L${cx - k},${y + h - 2.5}`);
  }
  return d.join(" ");
}

const nodeEndPos = (n) => (n.strand === "-" ? n.start : n.end); // where the walk leaves a node
const nodeStartPos = (n) => (n.strand === "-" ? n.end : n.start); // where the walk enters a node
const fmtN = (v, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString(undefined, { maximumFractionDigits: d }));

function TipBox({ tip }) {
  if (!tip) return null;
  return (
    <div style={{ position: "fixed", left: Math.min(tip.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1600) - 340), top: tip.y + 12, zIndex: 1100, maxWidth: 330, background: INK.raised, border: `1px solid ${INK.border}`, borderRadius: 4, padding: "6px 8px", boxShadow: "0 2px 8px rgba(0,0,0,0.15)", fontSize: 12, pointerEvents: "none" }}>
      {tip.lines.map((l, i) => (
        <div key={i} style={{ fontWeight: i === 0 ? 600 : 400, color: i === 0 ? INK.text : INK.textSecondary }}>{l}</div>
      ))}
    </div>
  );
}

/** Stacked lanes on one concatenated genome axis, gene track on top. */
const StackedLanes = memo(function StackedLanes({ walks, colorOf, spans, width, setTip }) {
  const { regions, total } = useMemo(() => concatRegions(walks), [walks]);
  // view window on the concatenated axis; reset to the whole axis whenever the regions change
  const [winState, setWinState] = useState({ total, win: [0, total || 1] });
  const win = winState.total === total ? winState.win : [0, total || 1];
  const setWin = useCallback((next) => setWinState((st) => ({ total, win: typeof next === "function" ? next(st.total === total ? st.win : [0, total || 1]) : next })), [total]);
  const plotW = Math.max(200, width - LABEL_W - 12);
  const [lo, hi] = win;
  const X = (u) => LABEL_W + ((u - lo) / Math.max(1e-9, hi - lo)) * plotW;
  const { lanes, height: lanesH } = useMemo(() => laneLayout(walks, { laneHeight: LANE_H, groupGap: 10 }), [walks]);
  const genes = useMemo(
    () =>
      genesInRegions(spans || [], regions, GBM_GENES)
        .map((g) => {
          const reg = regions.find((r) => r.chromosome === g.chromosome && g.start <= r.end && g.end >= r.start);
          return { ...g, a: axisPos(regions, g.chromosome, Math.max(g.start, reg.start)), b: axisPos(regions, g.chromosome, Math.min(g.end, reg.end)) };
        })
        .filter((g) => g.a != null && g.b != null),
    [spans, regions]
  );
  const svgRef = useRef(null);
  const drag = useRef(null);
  const H = TOP + GENE_H + lanesH + 6;

  // wheel zoom (non-passive so the page does not scroll while zooming)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      if (x < LABEL_W) return;
      e.preventDefault();
      setWin((w) => zoomWindow(w, e.deltaY > 0 ? 1.25 : 0.8, w[0] + ((x - LABEL_W) / plotW) * (w[1] - w[0]), total || 1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [plotW, total, setWin]);

  const onDown = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    if (e.clientX - r.left < LABEL_W) return;
    drag.current = { x: e.clientX, win };
  };
  const onMove = (e) => {
    if (!drag.current) return;
    const du = -((e.clientX - drag.current.x) / plotW) * (drag.current.win[1] - drag.current.win[0]);
    setWin(panWindow(drag.current.win, du, total || 1));
  };
  const onUp = () => {
    drag.current = null;
  };
  const tipAt = (e, lines) => setTip({ x: e.clientX, y: e.clientY, lines });

  const visRegions = regions.filter((r) => r.offset + r.width >= lo && r.offset <= hi);
  const visGenes = genes.filter((g) => g.b >= lo && g.a <= hi);
  const geneDetail = visGenes.length <= 250;
  const zoomTo = (r) => setWin([Math.max(0, r.offset - r.width * 0.02), Math.min(total, r.offset + r.width * 1.02)]);

  return (
    <div>
      <Space size={8} style={{ marginBottom: 4 }} wrap>
        <Button size="small" onClick={() => setWin((w) => zoomWindow(w, 0.6, (w[0] + w[1]) / 2, total || 1))}>zoom in</Button>
        <Button size="small" onClick={() => setWin((w) => zoomWindow(w, 1.6, (w[0] + w[1]) / 2, total || 1))}>zoom out</Button>
        <Button size="small" onClick={() => setWin([0, total || 1])}>whole view</Button>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Scroll to zoom, drag to pan, click a locus label to zoom to it. {regions.length} {regions.length === 1 ? "locus" : "loci"} on {new Set(regions.map((r) => r.chromosome)).size} chromosome{new Set(regions.map((r) => r.chromosome)).size === 1 ? "" : "s"}; only the regions the selected walks touch are shown (breaks between them).
        </Text>
      </Space>
      <svg ref={svgRef} width={width} height={H} style={{ display: "block", cursor: drag.current ? "grabbing" : "grab", userSelect: "none" }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { onUp(); setTip(null); }}>
        <defs>
          <clipPath id="wstack-clip">
            <rect x={LABEL_W} y={0} width={plotW} height={H} />
          </clipPath>
        </defs>
        <g clipPath="url(#wstack-clip)">
          {/* region bands, labels, ticks and breaks */}
          {visRegions.map((r, i) => {
            const x0 = X(r.offset);
            const x1 = X(r.offset + r.width);
            const ticks = regionTicks(Math.max(r.start, genomicAt(regions, Math.max(lo, r.offset))?.pos ?? r.start), Math.min(r.end, genomicAt(regions, Math.min(hi, r.offset + r.width))?.pos ?? r.end), Math.floor((Math.min(x1, LABEL_W + plotW) - Math.max(x0, LABEL_W)) / 90));
            return (
              <g key={`r${i}`}>
                <rect x={x0} y={TOP - 4} width={Math.max(0, x1 - x0)} height={H - TOP + 4} fill={i % 2 ? INK.panelAlt : INK.panel} />
                <text x={Math.max(x0, LABEL_W) + 3} y={11} fontSize={11.5} fontWeight={600} fill={INK.text} style={{ cursor: "pointer" }} onMouseDown={(e) => e.stopPropagation()} onClick={() => zoomTo(r)}>
                  {x1 - Math.max(x0, LABEL_W) >= 34 ? `chr${r.chromosome}` : ""}
                  {x1 - Math.max(x0, LABEL_W) >= 150 && <tspan fontWeight={400} fill={INK.muted}>{` ${(r.start / 1e6).toFixed(2)}-${(r.end / 1e6).toFixed(2)} Mb`}</tspan>}
                  <title>{`chr${r.chromosome}:${(r.start / 1e6).toFixed(2)}-${(r.end / 1e6).toFixed(2)} Mb (click to zoom)`}</title>
                </text>
                <line x1={x0} x2={x1} y1={TOP - 4} y2={TOP - 4} stroke={INK.axis} />
                {ticks.map((v) => {
                  const tx = X(axisPos(regions, r.chromosome, v));
                  return (
                    <g key={v}>
                      <line x1={tx} x2={tx} y1={TOP - 4} y2={TOP - 9} stroke={INK.axis} />
                      <text x={tx} y={TOP - 11} fontSize={10} textAnchor="middle" fill={INK.muted}>{(v / 1e6).toFixed(2)}</text>
                    </g>
                  );
                })}
                {i > 0 && (
                  <g>
                    <line x1={x0 - 2} x2={x0 - 2} y1={TOP - 6} y2={H} stroke={INK.faint} strokeDasharray="3 3" />
                    <text x={x0 - 4} y={TOP - 20} fontSize={11} textAnchor="end" fill={INK.faint}>{"//"}</text>
                  </g>
                )}
              </g>
            );
          })}
          {/* gene track */}
          <g transform={`translate(0,${TOP})`}>
            {visGenes.map((g) => {
              const xa = X(g.a);
              const xb = Math.max(xa + 1, X(g.b));
              if (!g.driver && !geneDetail) return null;
              const showLabel = g.driver || xb - xa > g.gene.length * 6.5;
              return (
                <g key={`${g.gene}${g.start}`} onMouseMove={(e) => tipAt(e, [`${g.gene}${g.driver ? " (GBM driver)" : ""}`, fmtMb(g.chromosome, g.start, g.end)])} onMouseLeave={() => setTip(null)}>
                  <rect x={xa} y={g.driver ? 2 : 6} width={xb - xa} height={g.driver ? 8 : 4} fill={g.driver ? INK.danger || "#cf1322" : INK.faint} />
                  {showLabel && <text x={(xa + xb) / 2} y={22} fontSize={g.driver ? 11 : 9.5} fontWeight={g.driver ? 700 : 400} textAnchor="middle" fill={g.driver ? INK.danger || "#cf1322" : INK.muted}>{g.gene}</text>}
                </g>
              );
            })}
          </g>
          {/* lanes */}
          <g transform={`translate(0,${TOP + GENE_H})`}>
            {lanes.map(({ walk: w, y }) => {
              const color = colorOf(w);
              const cy = y + LANE_H / 2 + 3;
              const rw = w.row;
              const walkLine = `${rw.display_name} (${rw.tumor}) · ${w.circular ? "circular" : "linear"} · ${fmtN(rw.n_cells)} cells, ${fmtN(rw.total_copies)} copies in total`;
              return (
                <g key={w.key}>
                  <line x1={LABEL_W} x2={LABEL_W + plotW} y1={cy} y2={cy} stroke={INK.grid} />
                  {w.nodes.map((n, ni) => {
                    const a = axisPos(regions, n.chromosome, n.start);
                    const b = axisPos(regions, n.chromosome, n.end);
                    if (a == null || b == null) return null;
                    const xa = X(a);
                    const xb = Math.max(xa + 2, X(b));
                    const lines = () => {
                      const g = genesInside(spans, [{ chromosome: n.chromosome, start: n.start, end: n.end }], { max: 8 });
                      return [walkLine, `segment ${ni + 1}/${w.nodes.length}: ${fmtMb(n.chromosome, n.start, n.end)} (${n.strand}) · ${((n.end - n.start + 1) / 1e6).toFixed(2)} Mb`, `genes: ${spans ? (g.genes.length ? `${g.genes.join(", ")}${g.total > g.genes.length ? ` (+${g.total - g.genes.length} more)` : ""}` : "none") : "not available (gene spans not exported)"}`, n.cn != null ? `graph CN of the segment (walks.json): ${fmtN(n.cn, 1)}` : "segment CN not available (drawn from the walk index coordinates)"];
                    };
                    return (
                      <g key={ni} onMouseEnter={(e) => tipAt(e, lines())} onMouseMove={(e) => setTip((t) => (t ? { ...t, x: e.clientX, y: e.clientY } : t))} onMouseLeave={() => setTip(null)}>
                        <polygon points={intervalPoints(xa, cy - BAR / 2, xb - xa, BAR, n.strand).join(",")} fill={color} fillOpacity={w.source === "walks" ? 0.9 : 0.45} stroke={color} />
                        <path d={chevronPath(xa, cy - BAR / 2, xb - xa - ARROW, BAR, n.strand, LABEL_W, LABEL_W + plotW)} stroke="#fff" strokeWidth={1.2} fill="none" />
                      </g>
                    );
                  })}
                  {w.junctions.map((j, ji) => {
                    const A = w.nodes[j.from];
                    const B = w.nodes[j.to];
                    const ga = axisPos(regions, A.chromosome, nodeEndPos(A));
                    const gb = axisPos(regions, B.chromosome, nodeStartPos(B));
                    if (ga == null || gb == null) return null;
                    const xa = X(ga);
                    const xb = X(gb);
                    if (j.type === "REF") return Math.abs(xb - xa) > 3 ? <line key={ji} x1={xa} x2={xb} y1={cy} y2={cy} stroke={INK.axis} strokeDasharray="2 2" /> : null;
                    const lift = Math.min(LANE_H * 0.42, 5 + Math.abs(xb - xa) / 10);
                    const yb = j.closing ? cy + BAR / 2 : cy - BAR / 2;
                    const yc = j.closing ? yb + lift : yb - lift;
                    const tip = [walkLine, `${j.closing ? "Closing junction (circle)" : "ALT junction"}: ${A.chromosome}:${nodeEndPos(A).toLocaleString()}${A.strand} → ${B.chromosome}:${nodeStartPos(B).toLocaleString()}${B.strand}${j.via ? ` (via ${j.via})` : ""}`, `junction CN: not exported per junction in walks.json; carried once per walk copy (${fmtN(rw.total_copies)} walk copies in ${fmtN(rw.n_cells)} cells)`];
                    return (
                      <path key={ji} d={`M${xa},${yb} C${xa},${yc} ${xb},${yc} ${xb},${yb}`} fill="none" stroke={j.closing ? INK.text : INK.danger || "#cf1322"} strokeWidth={1.6} strokeDasharray={j.closing ? "4 2" : undefined} onMouseMove={(e) => tipAt(e, tip)} onMouseLeave={() => setTip(null)} />
                    );
                  })}
                </g>
              );
            })}
          </g>
        </g>
        {/* lane labels */}
        <g transform={`translate(0,${TOP + GENE_H})`}>
          <text x={4} y={-GENE_H + 18} fontSize={11} fill={INK.muted}>genes (GBM drivers in red)</text>
          {lanes.map(({ walk: w, y }, i) => {
            const prev = lanes[i - 1];
            return (
              <g key={w.key}>
                {(!prev || prev.tumor !== w.row.tumor) && <line x1={0} x2={width} y1={y - 5} y2={y - 5} stroke={INK.border} />}
                <rect x={2} y={y + LANE_H / 2 - 2} width={8} height={8} fill={colorOf(w)} />
                <text x={14} y={y + LANE_H / 2 + 6} fontSize={12} fill={INK.text}>
                  <tspan fontWeight={600}>{w.row.display_name.length > 18 ? `${w.row.display_name.slice(0, 17)}…` : w.row.display_name}</tspan>
                  <tspan fill={INK.muted}>{` ${w.row.tumor}`}</tspan>
                  <title>{`${w.row.display_name} (${w.row.tumor})${w.source === "coordinates" ? " · drawn from the walk index coordinates (no walks.json walk: no junctions, no cells)" : ""}`}</title>
                </text>
                {w.source === "coordinates" && <text x={14} y={y + LANE_H / 2 + 17} fontSize={9.5} fill={INK.muted}>index coordinates only</text>}
              </g>
            );
          })}
        </g>
      </svg>
      <Space size={14} style={{ fontSize: 11.5, color: INK.muted }} wrap>
        <span>▶ segment with strand (chevrons)</span>
        <span><svg width={26} height={10}><path d="M2,9 C2,1 24,1 24,9" stroke={INK.danger || "#cf1322"} fill="none" strokeWidth={1.6} /></svg> ALT junction</span>
        <span><svg width={26} height={10}><path d="M2,1 C2,9 24,9 24,1" stroke={INK.text} strokeDasharray="4 2" fill="none" strokeWidth={1.6} /></svg> closing junction of a circular walk (below the lane)</span>
        <span>faded bar = walk drawn from index coordinates only</span>
      </Space>
    </div>
  );
});

/** Cells x walks copies heat map of one report (canvas), with the clade bar above. */
const CellBlock = memo(function CellBlock({ report, tumor, walks, meta, order, sortBy, setSortBy, colorOf, width, setTip, hrefOfRow, scaleMax, numbers }) {
  const canvasRef = useRef(null);
  const withCells = useMemo(() => walks.filter((w) => w.cells), [walks]);
  const copies = useMemo(() => new Map(withCells.map((w) => [w.key, copiesIndex(w.cells)])), [withCells]);
  const doc = Object.values(meta?.walkDocs || {}).find((d) => Array.isArray(d?.cells) && d.cells.length);
  const cellIds = useMemo(() => {
    if (doc) return doc.cells.map((c) => `${c}`);
    const s = new Set();
    withCells.forEach((w) => Object.keys(w.cells).forEach((id) => s.add(id)));
    return [...s];
  }, [doc, withCells]);
  const cladeOf = useMemo(() => {
    if (!meta?.clades) return null;
    const m = new Map(Object.entries(meta.clades.cells).map(([id, c]) => [idKey(id), c?.tumor_call && c.tumor_call !== "tumor" ? "normal" : c?.flat_clade_B || "unassigned"]));
    return (id) => m.get(idKey(id)) ?? "unassigned";
  }, [meta]);
  const sortKey = withCells.some((w) => w.key === sortBy) ? sortBy : "";
  const ordered = useMemo(() => {
    const cp = sortKey ? copies.get(sortKey) : null;
    return orderCells(cellIds, { treeOrder: meta?.leaves || [], cladeOf, order, sortBy: cp ? (id) => cp.get(idKey(id)) || 0 : null });
  }, [cellIds, meta, cladeOf, order, sortKey, copies]);
  const runs = useMemo(() => cladeRuns(ordered), [ordered]);
  const cladeColor = useMemo(() => {
    const m = {};
    let k = 0;
    runs.forEach((r) => {
      if (r.clade == null || m[r.clade]) return;
      m[r.clade] = r.clade === "unassigned" ? "#cfcfcf" : r.clade === "normal" ? "#7f7f7f" : CLADE_PALETTE[k++ % CLADE_PALETTE.length];
    });
    return m;
  }, [runs]);
  const blockMax = useMemo(() => Math.max(1, ...withCells.map((w) => Math.max(0, ...Object.values(w.cells).map(Number).filter(Number.isFinite)))), [withCells]);
  const max = scaleMax || blockMax;
  const measuredSets = useMemo(() => new Map(withCells.map((w) => [w.key, Array.isArray(w.measured) ? new Set(w.measured.map(idKey)) : null])), [withCells]);
  const stats = useMemo(() => new Map(withCells.map((w) => [w.key, carrierStats(copies.get(w.key), cellIds, measuredSets.get(w.key))])), [withCells, copies, cellIds, measuredSets]);
  const viewW = Math.max(100, width - HEAT_LABEL_W - 12);
  const fitW = ordered.length ? viewW / ordered.length : 1;
  const cw = numbers ? Math.max(fitW, NUM_CELL_W) : fitW;
  const plotW = Math.max(viewW, cw * ordered.length);
  const H = CLADE_BAR + 3 + withCells.length * CELL_ROW;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    cv.width = Math.round(plotW * dpr);
    cv.height = Math.round(H * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, plotW, H);
    if (cladeOf) {
      runs.forEach((r) => {
        ctx.fillStyle = cladeColor[r.clade] || "#cfcfcf";
        ctx.fillRect(r.from * cw, 0, Math.max(0.5, (r.to - r.from) * cw - (cw > 3 ? 0.5 : 0)), CLADE_BAR);
      });
    }
    withCells.forEach((w, wi) => {
      const cp = copies.get(w.key);
      const meas = measuredSets.get(w.key);
      const y = CLADE_BAR + 3 + wi * CELL_ROW;
      const h = CELL_ROW - 2;
      ctx.fillStyle = GAP_FILL;
      ctx.fillRect(0, y, cw * ordered.length, h);
      const gap = cw > 3 ? 0.6 : 0;
      ctx.font = "500 9.5px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ordered.forEach((c, ci) => {
        const k = idKey(c.id);
        const x = ci * cw;
        if (meas && !meas.has(k)) {
          ctx.fillStyle = NOT_MEASURED;
          ctx.fillRect(x, y, Math.max(0.6, cw - gap), h);
          return;
        }
        const v = cp.get(k) || 0;
        ctx.fillStyle = copiesColor(v, max) || ZERO_FILL;
        ctx.fillRect(x, y, Math.max(0.6, cw - gap), h);
        if (numbers && cw >= NUM_CELL_W - 0.01) {
          ctx.fillStyle = v > 0 ? copiesTextColor(v, max) : "#9a9a9a";
          ctx.fillText(v >= 100 || Number.isInteger(v) ? `${Math.round(v)}` : v.toFixed(1), x + cw / 2, y + h / 2 + 0.5);
        }
      });
    });
  }, [ordered, runs, cladeColor, cladeOf, withCells, copies, measuredSets, plotW, H, cw, max, numbers]);

  const hit = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const ci = Math.floor(x / cw);
    const wi = Math.floor((y - CLADE_BAR - 3) / CELL_ROW);
    return { cell: ordered[ci], walk: y >= CLADE_BAR + 3 ? withCells[wi] : null };
  };
  const onMove = (e) => {
    const { cell, walk } = hit(e);
    if (!cell) return setTip(null);
    const clade = cell.clade == null ? "clade not available (no clades_final.json)" : `flat clade B: ${cell.clade}`;
    if (!walk) return setTip({ x: e.clientX, y: e.clientY, lines: [cell.id, clade] });
    const ms = measuredSets.get(walk.key);
    const notMeasured = ms && !ms.has(idKey(cell.id));
    const v = copies.get(walk.key).get(idKey(cell.id)) || 0;
    const st = stats.get(walk.key);
    return setTip({
      x: e.clientX,
      y: e.clientY,
      lines: [
        `${walk.row.display_name}: ${notMeasured ? "not measured in this cell" : v > 0 ? `${fmtN(v, 1)} copies` : "0 copies (measured, not carried)"}`,
        `cell ${cell.id}`,
        clade,
        `walk in ${tumor}: ${st.carriers} of ${st.measured} measured cells carry it; median ${fmtN(st.median, 1)}, max ${fmtN(st.max, 1)} copies in carriers`,
        hrefOfRow(walk.row) ? `click: open ${tumor} ecDNA tab with this walk` : "no gOS walk to open",
      ],
    });
  };
  const onClick = (e) => {
    const { walk } = hit(e);
    const href = walk ? hrefOfRow(walk.row) : null;
    if (!href) return;
    if (getOpenInNewTab()) window.open(href, "_blank", "noopener");
    else window.location.assign(href);
  };
  const noCells = walks.filter((w) => !w.cells);
  return (
    <div style={{ marginBottom: 12 }}>
      <Space size={8} wrap style={{ marginBottom: 2 }}>
        <Text strong>{tumor}</Text>
        <Text type="secondary" style={{ fontSize: 12 }}>
          {report} · {ordered.length} cells · ordered by {order === "clade" && cladeOf ? "flat clade B blocks (tree order inside)" : meta?.treeName ? `tree (${meta.treeName})` : "listing order (tree not available)"}
          {sortKey ? `, sorted by copies of ${withCells.find((w) => w.key === sortKey)?.row.display_name}` : ""}
          {!cladeOf && " · clades not available (no clades_final.json in this report)"}
        </Text>
      </Space>
      {!scaleMax && <CnLegend max={max} label={`${tumor} scale`} />}
      <div style={{ display: "flex" }}>
        <div style={{ width: HEAT_LABEL_W, flex: "none", paddingTop: CLADE_BAR + 3 }}>
          {withCells.map((w) => {
            const st = stats.get(w.key);
            return (
              <div key={w.key} style={{ height: CELL_ROW, lineHeight: `${CELL_ROW}px`, fontSize: 11.5, whiteSpace: "nowrap", display: "flex", paddingRight: 8 }}>
                <span style={{ flex: "1 1 auto", overflow: "hidden", textOverflow: "ellipsis" }}>
                  <span style={{ display: "inline-block", width: 7, height: 7, background: colorOf(w), marginRight: 4 }} />
                  <Tooltip title={`${w.row.display_name} · ${sortKey === w.key ? "click: back to tree / clade order" : "click: sort cells by copies of this walk"}`}>
                    <a onClick={() => setSortBy(sortKey === w.key ? "" : w.key)} style={{ fontWeight: sortKey === w.key ? 700 : 400 }}>{w.row.display_name}</a>
                  </Tooltip>
                </span>
                <Tooltip title={`carriers (≥ 1 copy) of ${st.measured} measured cells; median and max copies in carriers`}>
                  <span style={{ flex: "none", marginLeft: 6, color: INK.textSecondary, fontVariantNumeric: "tabular-nums", fontSize: 11 }}>
                    {st.carriers}/{st.measured} cells · med {fmtN(st.median, 1)} · max {fmtN(st.max, 1)}
                  </span>
                </Tooltip>
              </div>
            );
          })}
        </div>
        <div style={{ overflowX: plotW > viewW + 1 ? "auto" : "visible", width: viewW, flex: "none" }}>
          <canvas ref={canvasRef} style={{ width: plotW, height: H, cursor: "pointer", display: "block" }} onMouseMove={onMove} onMouseLeave={() => setTip(null)} onClick={onClick} />
        </div>
      </div>
      {numbers && fitW < NUM_CELL_W && <div style={{ marginLeft: HEAT_LABEL_W }}><Text type="secondary" style={{ fontSize: 11 }}>{ordered.length} cells at {NUM_CELL_W} px each to fit the numbers: scroll sideways.</Text></div>}
      {cladeOf && (
        <Space size={[10, 2]} wrap style={{ marginLeft: HEAT_LABEL_W, fontSize: 11 }}>
          {Object.entries(cladeColor).map(([c, col]) => (
            <span key={c}><span style={{ display: "inline-block", width: 9, height: 9, background: col, marginRight: 3 }} />{c}</span>
          ))}
        </Space>
      )}
      {noCells.length > 0 && <div style={{ marginLeft: HEAT_LABEL_W }}><Text type="secondary" style={{ fontSize: 11.5 }}>No per-cell copies for {noCells.map((w) => w.row.display_name).join(", ")} (no walks.json walk).</Text></div>}
      <CoCarriage walks={withCells} copies={copies} cellIds={cellIds} />
    </div>
  );
});

/** Copies color legend with real copy-number ticks (log scale), plus the 0-copies and not-measured swatches. */
function CnLegend({ max, label }) {
  const W = 340;
  const x0 = 6;
  const ticks = cnTicks(max);
  const N = 60;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", margin: "2px 0 6px", marginLeft: HEAT_LABEL_W }}>
      <svg width={W + 2 * x0 + 14} height={30} aria-label="copies color scale">
        {Array.from({ length: N }, (_, i) => {
          const f = (i + 0.5) / N;
          return <rect key={i} x={x0 + (i * W) / N} y={2} width={W / N + 0.4} height={11} fill={copiesColor(Math.expm1(f * Math.log1p(max)), max)} />;
        })}
        {ticks.map((t) => (
          <g key={t.v}>
            <line x1={x0 + t.f * W} x2={x0 + t.f * W} y1={13} y2={17} stroke={INK.axis} />
            <text x={x0 + t.f * W} y={27} fontSize={10} textAnchor="middle" fill={INK.textSecondary} fontWeight={t.f === 1 ? 700 : 400}>{fmtN(t.v, 1)}</text>
          </g>
        ))}
      </svg>
      <Text type="secondary" style={{ fontSize: 11 }}>copies (log scale; {label}; max {fmtN(max, 1)})</Text>
      <span style={{ fontSize: 11 }}><span style={{ display: "inline-block", width: 12, height: 11, background: ZERO_FILL, border: `1px solid ${INK.border}`, verticalAlign: "middle", marginRight: 4 }} />0 copies (measured)</span>
      <span style={{ fontSize: 11 }}><span style={{ display: "inline-block", width: 12, height: 11, background: NOT_MEASURED, verticalAlign: "middle", marginRight: 4 }} />not measured</span>
    </div>
  );
}

function CoCarriage({ walks, copies, cellIds }) {
  const pairs = useMemo(() => {
    const list = walks.map((w) => ({ key: w.key, copies: copies.get(w.key), measured: Array.isArray(w.measured) ? new Set(w.measured.map(idKey)) : null }));
    const name = Object.fromEntries(walks.map((w) => [w.key, w.row.display_name]));
    return coCarriage(list, cellIds).map((p) => ({ ...p, nameA: name[p.a], nameB: name[p.b] }));
  }, [walks, copies, cellIds]);
  if (!pairs.length) return null;
  const pct = (v) => (v == null ? "–" : `${Math.round(100 * v)}%`);
  return (
    <div style={{ marginLeft: HEAT_LABEL_W, marginTop: 4, maxWidth: 760 }}>
      <Table
        size="small"
        rowKey={(p) => `${p.a}~${p.b}`}
        pagination={pairs.length > 10 ? { pageSize: 10, size: "small" } : false}
        dataSource={pairs}
        columns={[
          { key: "a", title: "Walk A", dataIndex: "nameA" },
          { key: "b", title: "Walk B", dataIndex: "nameB" },
          { key: "both", title: "Cells with both", dataIndex: "both", align: "right" },
          { key: "oa", title: "A only", dataIndex: "onlyA", align: "right" },
          { key: "ob", title: "B only", dataIndex: "onlyB", align: "right" },
          { key: "share", title: <Tooltip title="cells carrying both (≥ 1 copy each) / cells carrying either, over cells measured for both walks">Co-carriage</Tooltip>, dataIndex: "share", align: "right", render: pct, sorter: (x, y) => (x.share ?? -1) - (y.share ?? -1), defaultSortOrder: "descend" },
          { key: "n", title: "Cells measured", dataIndex: "n", align: "right" },
        ]}
      />
    </div>
  );
}

/**
 * Selected walks of the cohort walk index stacked on one genome axis (one lane per walk, gene track with drivers),
 * then per report a cells x walks copies heat map (tree or flat clade B order) with co-carriage of walk pairs.
 */
export default function CohortWalksStacked({ dataset, rows, allTumors, state, setState, hrefOfRow }) {
  const data = useStackData(dataset, rows);
  const { spans } = useGeneSpans(dataset);
  const [ref, width] = useContainerWidth(1200);
  const [tip, setTip] = useState(null);
  const walks = useMemo(
    () =>
      rows.map((r) => {
        const f = walkFileOf(r.walk_set);
        const doc = r.report && f ? data.byReport[r.report]?.walkDocs?.[f] : null;
        const w = doc && r.gos_id != null ? (doc.walks || []).find((x) => `${x.id}` === `${r.gos_id}`) : null;
        return stackWalk(r, w);
      }),
    [rows, data]
  );
  const colors = useMemo(() => stackColors(allTumors, rows.map((r) => r.key)), [allTumors, rows]);
  const colorOf = useCallback((w) => (state.color === "walk" ? colors.walk[w.key] : colors.tumor[w.row.tumor]) || INK.faint, [state.color, colors]);
  const setSortBy = useCallback((k) => setState({ sortBy: k }), [setState]);
  const blocks = useMemo(() => {
    const m = new Map();
    walks.forEach((w) => {
      if (!w.row.report) return;
      if (!m.has(w.row.report)) m.set(w.row.report, { report: w.row.report, tumor: w.row.tumor, walks: [] });
      m.get(w.row.report).walks.push(w);
    });
    return [...m.values()].sort((a, b) => a.tumor.localeCompare(b.tumor) || a.report.localeCompare(b.report));
  }, [walks]);
  const missing = walks.filter((w) => w.source === "coordinates" && rowOpenable(w.row));
  // one absolute scale across every tumor and walk shown (default), or each tumor block up to its own max
  const globalMax = useMemo(() => Math.max(1, ...walks.filter((w) => w.cells).map((w) => Math.max(0, ...Object.values(w.cells).map(Number).filter(Number.isFinite)))), [walks]);
  const scaleMax = state.scale === "tumor" ? null : globalMax;
  if (!rows.length) return null;
  return (
    <Card size="small" title={`Selected walks on one genome axis (${rows.length})`} extra={<a onClick={() => setState({ keys: [] })}>clear selection</a>}>
      <div ref={ref} style={{ width: "100%" }}>
        <Space wrap size={[14, 6]} style={{ marginBottom: 6 }}>
          <Space size={4}><Text>Color by</Text><Segmented size="small" value={state.color} onChange={(v) => setState({ color: v })} options={[{ value: "tumor", label: "tumor" }, { value: "walk", label: "walk" }]} /></Space>
          <Space size={4}><Text>Cells ordered by</Text><Segmented size="small" value={state.order} onChange={(v) => setState({ order: v })} options={[{ value: "tree", label: "tree" }, { value: "clade", label: "flat clade B" }]} /></Space>
          <Space size={4}>
            <Text>Sort cells by copies of</Text>
            <Select size="small" allowClear placeholder="none" style={{ minWidth: 200 }} value={state.sortBy || undefined} onChange={(v) => setState({ sortBy: v || "" })} options={walks.filter((w) => w.cells).map((w) => ({ value: w.key, label: `${w.row.display_name} (${w.row.tumor})` }))} />
          </Space>
          <Space size={4}><Text>Copies scale</Text><Segmented size="small" value={state.scale} onChange={(v) => setState({ scale: v })} options={[{ value: "all", label: "shared (all tumors)" }, { value: "tumor", label: "per tumor" }]} /></Space>
          <Space size={4}><Switch size="small" checked={state.numbers} onChange={(v) => setState({ numbers: v })} /><Text>copies in squares</Text></Space>
          {data.status === "loading" && <Spin size="small" />}
        </Space>
        {missing.length > 0 && data.status === "ok" && <Alert type="warning" showIcon style={{ marginBottom: 6, padding: "2px 8px" }} message={`Not found in the report's walk file, drawn from the index coordinates: ${missing.map((w) => `${w.row.display_name} (${w.row.tumor})`).join(", ")}`} />}
        <StackedLanes walks={walks} colorOf={colorOf} spans={spans} width={width} setTip={setTip} />
        <div style={{ marginTop: 14 }}>
          <Space size={10} wrap style={{ marginBottom: 6 }}>
            <Text strong>Cells carrying the selected walks</Text>
            <Text type="secondary" style={{ fontSize: 12 }}>copies of each walk per cell (hover a square for the exact number); beside each walk: carriers / measured cells, median and max copies in carriers; click a square to open the tumor's ecDNA tab with that walk (the link selects the walk, not the cell)</Text>
          </Space>
          {scaleMax ? <CnLegend max={scaleMax} label="shared scale (all tumors and walks shown)" /> : null}
          {data.status === "loading" ? <Spin /> : blocks.length ? blocks.map((b) => <CellBlock key={b.report} {...b} meta={data.byReport[b.report]} scaleMax={scaleMax} numbers={state.numbers} order={state.order} sortBy={state.sortBy} setSortBy={setSortBy} colorOf={colorOf} width={width} setTip={setTip} hrefOfRow={hrefOfRow} />) : <Empty description="No per-cell copies for the selected walks (figure walks without a gOS walk)." />}
        </div>
      </div>
      <TipBox tip={tip} />
    </Card>
  );
}
