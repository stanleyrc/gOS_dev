import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button, Card, Checkbox, Col, Empty, Row, Segmented, Space, Switch, Tag, Tooltip, Typography } from "antd";
import { tableFromIPC } from "apache-arrow";
import singleCellActions, { SC_TRACKS } from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import useCovQc from "./useCovQc";
import { TrackPlot } from "./cellTracksPanel";
import ColorTag from "./colorTag";
import ScErrorBoundary from "./errorBoundary";
import Wrapper from "./index.style";
import { casePath, loadCellTrack, tryGet } from "../../redux/singleCell/loaders";
import TrackOptionsBar from "./trackOptionsBar";
import PinnedGenesOverlay from "./pinnedGenesOverlay";
import { storedTrack } from "../../helpers/singleCell/hetTracks";
import { cellTrackRanges } from "../../helpers/singleCell/trackScale";
import { UNIT_TRACK_FILES, ZOOM_1KB_BP, allelicModeLabel, allelicTrack, domainsSpan, probeFile, sliceCoverage, unitAllelicModes, unitHetModes, unitTrackUnavailable } from "../../helpers/singleCell/unitTrackFiles";
import { GroupAtacTracks, useGroupAtacIndex } from "./groupAtacTracks";
import { atacEntryFor } from "../../helpers/singleCell/groupAtac";
import { dataToGenome } from "../../helpers/utility";
import { cellCnRange, coverageInView, graphMaxInView } from "../../helpers/singleCell/cellYScale";
import {
  MAX_GROUPS,
  VIEWS,
  focusCellOf,
  formatBytes,
  groupIdOfSummary,
  GROUPING_PARAM,
  groupOfCell,
  readGroupView,
  writeGroupState,
} from "../../helpers/singleCell/groupGraphs";

const { Text } = Typography;
const PLOT_HEIGHT = 160;
const LOADING = { status: "loading" }; // one object, so memoized ranges do not recompute every render
// the cell tracks panel's nesting (card padding, row gutter, block border / padding), so the plots line up with the heatmap
const TRACK_NESTING = { left: 35, right: 21 };
const VIEW_LABELS = { cells: "Cells", graphs: "Pseudobulks", both: "Both" };
const searchNow = () => (typeof window !== "undefined" ? window.location.search : "");
const replaceSearch = (next) => {
  try {
    if (next !== window.location.search) window.history.replaceState(window.history.state, "", `${window.location.pathname}${next}${window.location.hash}`);
  } catch (e) {
    // no history (tests)
  }
};

/**
 * View (cells | graphs | both) and picked groups of a report with cell groups (brief 74), kept in the URL
 * (?view=, ?group=, ?only=). Brief 82: Both is the default; a click on a cell (Both / Graphs) focuses it: its group's
 * pseudobulk graph + coverage are shown (same group: nothing reloads), with the cell's own coverage below; a cell whose
 * group has no graph (or no group) shows the cell's own graph and coverage. Hovering a cell row prefetches its group's files.
 * Brief 95: the pick is the redux group selection (whole clades: chips, a click on a group's label / colored bar /
 * summary row); "Show selected only" limits the heatmap to it; up to MAX_GROUPS of the picked graphs stack below.
 */
export function useGroupGraphState() {
  const dispatch = useDispatch();
  const groups = useSelector((s) => s.SingleCell.groups);
  const patient = useSelector((s) => s.SingleCell.patient);
  const selected = useSelector((s) => s.SingleCell.selectedCellIds);
  const hovered = useSelector((s) => s.SingleCell.hoveredCellId);
  const pick = useSelector((s) => s.SingleCell.groupSel);
  const only = useSelector((s) => s.SingleCell.groupOnly);
  const dataset = useSelector((s) => s.Settings.dataset);
  const chromoBins = useSelector((s) => s.Settings.chromoBins);
  const [focus, setFocus] = useState(null); // { cellId, groupId } of the last clicked cell (brief 82)
  const ids = useMemo(() => (groups || []).map((g) => g.id), [groups]);
  const [view, setViewState] = useState(() => readGroupView(searchNow()));
  // brief 95: a report switch (Pseudobulks <-> Cells / Both of one card) re-reads the view from the link
  const caseId = patient?.caseReportId;
  useEffect(() => {
    if (caseId) setViewState(readGroupView(searchNow()));
    setFocus(null);
  }, [caseId]);
  useEffect(() => {
    if (!ids.length) return;
    replaceSearch(writeGroupState(searchNow(), { view, pick, only }));
  }, [view, pick, only, ids.length]);
  const setPick = useCallback((p) => dispatch(singleCellActions.updateGroupSelection([...new Set(p)])), [dispatch]);
  const setOnly = useCallback((on) => dispatch(singleCellActions.updateGroupOnly(on)), [dispatch]);
  // graphs / both without a pick (and no focused cell): the first group with a graph is shown, not ticked (brief 95:
  // ticks are the user's own, since they also drive "Show selected only")
  const firstWithGraph = useMemo(() => (groups || []).find((g) => g.graph)?.id || null, [groups]);
  const setView = useCallback((v) => setViewState(VIEWS.includes(v) ? v : "cells"), []);
  // brief 82: cell clicks (the newest cell of the selection)
  const prevSel = useRef([]);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const before = prevSel.current;
    prevSel.current = selected || [];
    if (!ids.length) return;
    const cellId = focusCellOf(before, selected);
    if (!cellId) {
      if (!(selected || []).length) setFocus(null);
      return;
    }
    const g = groupOfCell(groups, cellId);
    setFocus((f) => (f && f.cellId === cellId ? f : { cellId, groupId: g ? g.id : null }));
    const p = pickRef.current;
    // one group picked (or none): the cell's group replaces it; several ticked (brief 95): its group is added
    if (g && g.graph) {
      if (!p.includes(g.id)) setPick(p.length > 1 ? [...p, g.id] : [g.id]);
    } else if (p.length === 1) setPick([]);
  }, [selected, ids, groups, setPick]);
  // brief 82: hovering a cell row for a moment prefetches its group's graph + coverage (cached; a click then shows them at once)
  useEffect(() => {
    if (view === "cells" || hovered == null || !dataset) return undefined;
    const g = groupOfCell(groups, hovered);
    if (!g || !g.graph) return undefined;
    const timer = setTimeout(() => {
      loadCellTrack(dataset, g.graph, "total", chromoBins);
      if (g.coverage) loadCellTrack(dataset, g.graph, "coverage", chromoBins);
    }, 400);
    return () => clearTimeout(timer);
  }, [hovered, view, groups, dataset, chromoBins]);
  // summary-row clicks
  const seen = useRef(new Set());
  useEffect(() => {
    const now = (selected || []).map(groupIdOfSummary).filter((g) => g && ids.includes(g));
    const added = now.filter((g) => !seen.current.has(g));
    seen.current = new Set(now);
    if (!added.length) return;
    setPick([...pickRef.current, ...added]);
    setViewState((v) => (v === "cells" ? "both" : v));
  }, [selected, ids, setPick]);
  return { active: ids.length > 0 && Boolean(patient), groups: groups || [], view, setView, pick, setPick, only, setOnly, focus, firstWithGraph };
}

/** Switch the open report of a two-report card (brief 95), keeping the link's view for the target. */
function useOpenReport() {
  const dispatch = useDispatch();
  return useCallback(
    (report, view = null) => {
      const p = new URLSearchParams(searchNow());
      if (view && view !== "both") p.set("view", view);
      else p.delete("view");
      const s = p.toString();
      replaceSearch(s ? `?${s}` : "");
      dispatch(settingsActions.updateCaseReport(report));
    },
    [dispatch]
  );
}

/** "Hide QC-fail cells" with the count it hides (brief 95); disabled, with the reason, when the cells have no QC fields. */
export function QcFailToggle() {
  const { hide, setHide, available, failedIds } = useCovQc();
  const cells = useSelector((s) => s.SingleCell.cells);
  const real = useMemo(() => cells.filter((c) => !c.group_summary), [cells]);
  const failed = useMemo(() => real.filter((c) => failedIds.has(c.cell_id) || failedIds.has(`${c.cell_id}`)).length, [real, failedIds]);
  const tip = available
    ? "On by default: the cells that fail the coverage QC thresholds are hidden (MAPD, zero-bin and CN0 fractions, segments per Gb; edit them in the QC tab) from the heatmap and every other view; ?hidelowqc=0 shows them. Pseudobulk graphs were built from a fixed cell set, so their cell counts stay as built."
    : "Not available: this report's rows carry no per-cell coverage QC fields (qc_mapd, qc_zero_bin_frac, qc_cn0_frac, qc_seg_per_gb).";
  if (available && hide) {
    return (
      <Tooltip title={tip}>
        <span data-qc-toggle="on" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Text data-qc-count={`${failed}/${real.length}`}>{`QC-fail hidden: ${failed} of ${real.length}`}</Text>
          <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setHide(false)} data-qc-show>
            show
          </Button>
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip title={tip}>
      <span data-qc-toggle={available ? "off" : "disabled"} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <Checkbox checked={false} disabled={!available} onChange={(e) => setHide(e.target.checked)}>
          Hide QC-fail cells
        </Checkbox>
        {available && (
          <Text type="secondary" data-qc-count={`${failed}/${real.length}`}>
            {`${failed} of ${real.length} fail`}
          </Text>
        )}
      </span>
    </Tooltip>
  );
}

/**
 * The card's toggle row (brief 95), above the heatmap of every single-cell report: View (Cells | Pseudobulks | Both;
 * Pseudobulks opens the card's graph picker report when it has one), Group by (when the report has several groupings),
 * Hide QC-fail cells, and the group chips with "Show selected only" (whole clades).
 */
export function GroupViewBar({ state }) {
  const dispatch = useDispatch();
  const cloneColors = useSelector((s) => s.SingleCell.cloneColors);
  const cardViews = useSelector((s) => s.SingleCell.cardViews);
  const groupings = useSelector((s) => s.SingleCell.groupings);
  const grouping = useSelector((s) => s.SingleCell.grouping);
  const patient = useSelector((s) => s.SingleCell.patient);
  const openReport = useOpenReport();
  const caseId = patient?.caseReportId;
  const onPicker = Boolean(cardViews && caseId === cardViews.pseudobulks);
  const viewValue = onPicker ? "graphs" : state.active ? state.view : "cells";
  // a cells report without groups (no Both) offers Cells | Pseudobulks only; the picker report shows its cells report's options
  const viewOptions = state.active || onPicker ? VIEWS.map((v) => ({ value: v, label: VIEW_LABELS[v] })) : cardViews ? ["cells", "graphs"].map((v) => ({ value: v, label: VIEW_LABELS[v] })) : null;
  const onView = (v) => {
    if (cardViews && v === "graphs") {
      if (!onPicker) openReport(cardViews.pseudobulks);
      return;
    }
    if (onPicker) {
      openReport(cardViews.cells, v);
      return;
    }
    if (!state.active && v !== "cells") return;
    state.setView(v);
  };
  const onGrouping = (id) => {
    const p = new URLSearchParams(searchNow());
    p.set(GROUPING_PARAM, id);
    p.delete("group");
    p.delete("groups");
    p.delete("only");
    replaceSearch(`?${p.toString()}`);
    if (caseId) dispatch(singleCellActions.fetchSingleCellData(caseId));
  };
  const activeGrouping = (groupings || []).find((g) => g.id === grouping);
  const { groups = [], pick = [], only = false } = state;
  const toggle = (id) => state.setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  const viewTip = cardViews
    ? "Cells: the per-cell CN heatmap. Pseudobulks: the graph picker of this sample's pseudobulk genome graphs (one row per pseudobulk). Both: the heatmap with the picked groups' pseudobulk graphs below, on the same locus."
    : "Cells: the per-cell CN heatmap. Pseudobulks: the picked groups' pseudobulk graphs (and coverage) alone. Both: the heatmap with the graphs below, on the same locus.";
  return (
    <div className="sc-group-view-bar" data-group-view-bar data-card-views={cardViews ? `${cardViews.cells}|${cardViews.pseudobulks}` : ""}>
      <Space wrap size={[16, 4]}>
        {viewOptions && (
          <Space size={6}>
            <Tooltip title={viewTip}>
              <Text strong>View</Text>
            </Tooltip>
            <Segmented size="small" value={viewValue} onChange={onView} options={viewOptions} data-group-view={viewValue} />
          </Space>
        )}
        {!onPicker && (groupings || []).length > 1 && (
          <Space size={6}>
            <Text strong>Group by</Text>
            <Segmented
              size="small"
              value={grouping}
              onChange={onGrouping}
              options={groupings.map((g) => ({ value: g.id, label: g.label }))}
              data-grouping={grouping}
            />
            {activeGrouping && (activeGrouping.note || !activeGrouping.nGraphs) && (
              <Text type="secondary" data-grouping-note>{activeGrouping.note || "no pseudobulk graphs: groups the heatmap rows only"}</Text>
            )}
          </Space>
        )}
        {!onPicker && <QcFailToggle />}
      </Space>
      {state.active && !onPicker && (
        <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }} data-group-chips>
          <Tooltip title="Tick whole groups (clades). A click on a group's label, colored bar or summary row in the heatmap picks it too (Ctrl / Cmd / Shift-click adds). Both shows the ticked groups' pseudobulk graphs stacked; 'Show selected only' limits the heatmap to them.">
            <Text strong style={{ marginRight: 4 }}>Groups</Text>
          </Tooltip>
          {groups.map((g) => (
            <Tag.CheckableTag
              key={g.id}
              checked={pick.includes(g.id)}
              onChange={() => toggle(g.id)}
              data-group-chip={g.id}
              style={{ border: "1px solid #d9d9d9", marginInlineEnd: 0 }}
            >
              <span style={{ display: "inline-block", width: 9, height: 9, marginRight: 4, background: cloneColors?.[g.label] || g.color || "#999" }} />
              {`${g.label}${/\(\d+ cells\)/.test(g.label) ? "" : ` · ${g.n_cells ?? g.cells.length} cells`}${g.graph ? "" : " · no graph"}`}
            </Tag.CheckableTag>
          ))}
          <Button size="small" type={only ? "primary" : "default"} disabled={!pick.length && !only} onClick={() => state.setOnly(!only)} data-group-only={only ? "1" : "0"}>
            {only ? "Show all" : `Show selected only${pick.length ? ` (${pick.length})` : ""}`}
          </Button>
          {pick.length > 0 && (
            <Button size="small" type="link" onClick={() => state.setPick([])} data-group-clear>
              clear
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// raw complex.json -> converted genome (for the y range), cached by identity
const converted = new WeakMap();
const genomeOf = (raw, chromoBins) => {
  if (!raw) return null;
  const hit = converted.get(raw);
  if (hit && hit.chromoBins === chromoBins) return hit.genome;
  const genome = dataToGenome({ settings: raw.settings || {}, intervals: raw.intervals || [], connections: raw.connections || [] }, chromoBins);
  converted.set(raw, { chromoBins, genome });
  return genome;
};

// one track of a unit (group graph folder or cell), loaded through the shared cache (loadCellTrack): same unit = no reload
function useUnitTrack(dataset, unit, track, chromoBins, enabled = true) {
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (!enabled || !unit || !dataset) {
      setRes(null);
      return undefined;
    }
    let alive = true;
    setRes({ status: "loading" });
    loadCellTrack(dataset, unit, track, chromoBins).then((r) => alive && setRes(r));
    return () => {
      alive = false;
    };
  }, [dataset, unit, track, chromoBins, enabled]);
  return res;
}

// brief 102: which optional track files a pseudobulk folder has (HEAD probes, cached), so its options enable themselves
function useUnitFiles(dataset, unit, names) {
  const [files, setFiles] = useState({});
  const key = names.join("|");
  useEffect(() => {
    setFiles({});
    if (!dataset || !unit) return undefined;
    let alive = true;
    names.forEach((name) =>
      probeFile(casePath(dataset, unit, name)).then((ok) => alive && setFiles((f) => ({ ...f, [name]: ok })))
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, unit, key]);
  return files;
}

// brief 151: the version-menu labels of a unit's allelic CN versions, read from each version's file (cached per URL).
// Only fetched while the version menu is shown; the fixed labels are used until then and for files without solver metadata.
const allelicLabelCache = new Map();
function useAllelicModeLabels(dataset, unit, modes, enabled) {
  const [labels, setLabels] = useState({});
  const key = modes.join("|");
  useEffect(() => {
    setLabels({});
    if (!enabled || !dataset || !unit) return undefined;
    let alive = true;
    modes.forEach((mode) => {
      const url = casePath(dataset, unit, mode === "hetblock" ? UNIT_TRACK_FILES.allelicHetblock : UNIT_TRACK_FILES.allelic);
      if (!allelicLabelCache.has(url)) {
        allelicLabelCache.set(
          url,
          tryGet(url)
            .then((res) => allelicModeLabel(mode, res && res.status === "ok" ? res.data : null))
            .catch(() => allelicModeLabel(mode, null))
        );
      }
      allelicLabelCache.get(url).then((v) => alive && setLabels((l) => ({ ...l, [mode]: v })));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, unit, key, enabled]);
  return labels;
}

// brief 102: a pseudobulk's 1 kb coverage (coverage_1kb.arrow), decoded once into typed columns (small LRU), sliced to the shown windows
const zoomCols = new Map();
function loadZoomCols(dataset, unit) {
  const key = `${dataset.id}/${unit}`;
  if (!zoomCols.has(key)) {
    const p = tryGet(casePath(dataset, unit, UNIT_TRACK_FILES.coverage1kb), { responseType: "arraybuffer" })
      .then((res) => {
        if (res.status !== "ok") return res;
        const table = tableFromIPC(res.data);
        return { status: "ok", cols: { x: table.getChild("x").toArray(), y: table.getChild("y").toArray(), color: table.getChild("color")?.toArray() } };
      })
      .catch((error) => ({ status: "error", error }));
    zoomCols.set(key, p);
    while (zoomCols.size > 4) zoomCols.delete(zoomCols.keys().next().value);
  }
  return zoomCols.get(key);
}
function useZoomCoverage(dataset, unit, enabled, domains) {
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (!enabled || !unit || !dataset) {
      setRes(null);
      return undefined;
    }
    let alive = true;
    loadZoomCols(dataset, unit).then((r) => alive && setRes(r));
    return () => {
      alive = false;
    };
  }, [dataset, unit, enabled]);
  return useMemo(() => {
    if (!res) return null;
    if (res.status !== "ok") return res;
    return { status: "ok", data: sliceCoverage(res.cols, domains) };
  }, [res, domains]);
}

/** One track of a unit (pseudobulk folder or cell) through the shared track cache; `data` given = already loaded. */
function UnitTrack({ dataset, unit, label, track, chromoBins, range = null, windowRange = null, data = undefined }) {
  const loaded = useUnitTrack(dataset, unit, track, chromoBins, data === undefined);
  const res = data === undefined ? loaded : data;
  return (
    <Col span={24} data-unit-track={`${unit}|${track}`}>
      <ScErrorBoundary resetKey={`${unit}|${track}`}>
        <TrackPlot cellId={label} track={track} data={res?.data} status={res?.status || "loading"} error={res?.error} chromoBins={chromoBins} commonRangeY={windowRange ? null : range} windowRangesY={windowRange} height={PLOT_HEIGHT} />
      </ScErrorBoundary>
    </Col>
  );
}

const PB_TRACK_FILES = [UNIT_TRACK_FILES.allelic, UNIT_TRACK_FILES.allelicHetblock, UNIT_TRACK_FILES.hetsnps, UNIT_TRACK_FILES.hetblocks, UNIT_TRACK_FILES.mutations];
const ZOOM_FILES = [UNIT_TRACK_FILES.coverage1kb];
const CELL_TRACKS_MAX = 2; // member cells drawn under one pseudobulk (each coverage plot is a WebGL canvas)

function GroupBlock({ group, dataset, chromoBins, domains, color, trackPadding, focusCell = null, atacIndex = null }) {
  const globalHetMode = useSelector((s) => s.SingleCell.hetMode) || "snps";
  const selected = useSelector((s) => s.SingleCell.selectedCellIds);
  // brief 102: the same track options as the cell tracks panel, per pseudobulk panel. Total CN + coverage on by default (brief 82).
  const [tracks, setTracks] = useState(() => ["total", ...(group.coverage ? ["coverage"] : [])]);
  const [yAx, setYAx] = useState({ mode: "shared", custom: null });
  const [hetModeLocal, setHetMode] = useState(globalHetMode);
  const [cellTracks, setCellTracks] = useState(true);
  const files = useUnitFiles(dataset, group.graph, PB_TRACK_FILES);
  const unavailable = useMemo(() => unitTrackUnavailable(files, group), [files, group]);
  const hetModes = useMemo(() => unitHetModes(files), [files]);
  const hetMode = hetModes.includes(hetModeLocal) ? hetModeLocal : hetModes[0];
  // brief 114: allelic CN version (beta-binomial allelic.json / het-block JaBbA allelic_hetblock.json), per panel
  const [allelicModeLocal, setAllelicMode] = useState("bb");
  const allelicModes = useMemo(() => unitAllelicModes(files), [files]);
  const allelicMode = allelicModes.includes(allelicModeLocal) ? allelicModeLocal : allelicModes[0];
  const on = (track) => tracks.includes(track) && !unavailable[track];
  const allelicModeLabels = useAllelicModeLabels(dataset, group.graph, allelicModes, on("allelic") && allelicModes.length > 1);
  const showCov = on("coverage");
  // coverage: the 100 kb display copy; the 1 kb file when the shown windows are <= 20 Mb together and the folder has it
  const zoomed = domainsSpan(domains) <= ZOOM_1KB_BP;
  const zoomFiles = useUnitFiles(dataset, showCov && zoomed ? group.graph : null, ZOOM_FILES);
  const use1kb = showCov && zoomed && zoomFiles[UNIT_TRACK_FILES.coverage1kb] === true;
  const graph = useUnitTrack(dataset, group.graph, "total", chromoBins) || LOADING;
  const cov100 = useUnitTrack(dataset, group.graph, "coverage", chromoBins, showCov && !use1kb);
  const cov1kb = useZoomCoverage(dataset, group.graph, use1kb, domains);
  const cov = use1kb ? cov1kb : cov100;
  const genome = graph.status === "ok" ? genomeOf(graph.data, chromoBins) : null;
  const covOk = Boolean(showCov && cov?.status === "ok" && cov.data?.hasFit);
  const range = useMemo(() => {
    const c = covOk ? coverageInView(cov.data.dataPointsX, cov.data.dataPointsY1, domains) : null;
    return cellCnRange({ graphMax: graphMaxInView(genome?.intervals, domains), coverage: c });
  }, [genome, cov, covOk, domains]);
  const wr = useMemo(
    () =>
      cellTrackRanges({
        intervals: genome?.intervals,
        covX: covOk ? cov.data.dataPointsX : null,
        covY: covOk ? cov.data.dataPointsY1 : null,
        hasFit: covOk,
        windows: domains || [],
        mode: yAx.mode,
        custom: yAx.custom,
      }),
    [genome, cov, covOk, domains, yAx]
  );
  // allelic CN shares the CN scale: the shared range, or the top of the per-window ranges
  const allelicRange = wr && wr.total.length ? [0, Math.max(...wr.total.map((r) => r[1]))] : range;
  // "Cell tracks" on a pseudobulk: the selected cells of this group (heatmap clicks; newest first), up to CELL_TRACKS_MAX, same ticked tracks
  const members = useMemo(() => new Set((group.cells || []).map(String)), [group.cells]);
  const memberSel = useMemo(() => {
    const ids = (selected || []).filter((c) => members.has(String(c))).reverse();
    if (focusCell != null && !ids.map(String).includes(String(focusCell))) ids.unshift(focusCell);
    return ids;
  }, [selected, members, focusCell]);
  const shownCells = cellTracks ? memberSel.slice(0, CELL_TRACKS_MAX) : [];
  const cellTrackKeys = SC_TRACKS.filter((t) => tracks.includes(t)).map((t) => storedTrack(t, globalHetMode));
  const covNote = group.coverage
    ? `coverage ${use1kb ? "1 kb (zoomed in)" : "100 kb display; 1 kb when zoomed to ≤ 20 Mb"}${group.coverage_bytes && !use1kb ? ` (${formatBytes(Number(group.coverage_bytes))})` : ""}`
    : null;
  return (
    <Col span={24}>
      <div className="sc-cell-block" style={{ borderLeftColor: color }} data-group-block={group.id}>
        <div className="sc-cell-title">
          {/* the graph's own row label when the bundle gives one (dATAC: "Pseudobulk · T0_B clade 1 · 170 cells · 1 kb") */}
          <Text strong>{group.graph_label || `${group.label} pseudobulk`}</Text>
          <ColorTag color={color}>{group.label}</ColorTag>
          <Text type="secondary">
            {`${group.n_cells ?? group.cells.length} cells${group.ploidy != null ? ` · ψ ${Number(group.ploidy).toFixed(2)}` : ""} · ${group.graph}`}
          </Text>
        </div>
        <div className="sc-pb-track-options" data-pb-track-options={group.id} style={{ margin: "2px 0 6px" }}>
          <TrackOptionsBar
            leading={
              <Tooltip title="Cell tracks: the ticked tracks of the cells you select in the heatmap that belong to this group (up to 2 under each pseudobulk; every selected cell is in the Cell tracks panel below).">
                <Space size={6} data-pb-cell-tracks={cellTracks ? "on" : "off"}>
                  <Switch size="small" checked={cellTracks} onChange={setCellTracks} />
                  <Text>Cell tracks</Text>
                </Space>
              </Tooltip>
            }
            visibleTracks={tracks}
            onTracks={setTracks}
            unavailable={unavailable}
            yAx={yAx}
            onYAx={setYAx}
            aboveTotal={wr?.above || 0}
            hetMode={hetMode}
            onHetMode={setHetMode}
            hetModes={hetModes}
            allelicMode={allelicMode}
            onAllelicMode={setAllelicMode}
            allelicModes={allelicModes}
            allelicModeLabels={allelicModeLabels}
            pinMaxWidth={200}
            trailing={covNote && showCov ? <Text type="secondary" data-pb-cov-res={use1kb ? "1kb" : "100kb"}>{covNote}</Text> : null}
          />
        </div>
        <Row gutter={[16, 12]} style={trackPadding}>
          {on("total") && (
            <UnitTrack dataset={dataset} unit={group.graph} label={group.label} track="total" chromoBins={chromoBins} range={range} windowRange={wr ? wr.total : null} data={graph} />
          )}
          {showCov && (
            <UnitTrack dataset={dataset} unit={group.graph} label={group.label} track="coverage" chromoBins={chromoBins} range={covOk ? range : null} windowRange={wr && covOk ? wr.coverage : null} data={cov || LOADING} />
          )}
          {on("allelic") && <UnitTrack dataset={dataset} unit={group.graph} label={group.label} track={allelicTrack(allelicMode)} chromoBins={chromoBins} range={allelicRange} />}
          {on("hetsnps") && <UnitTrack dataset={dataset} unit={group.graph} label={group.label} track={storedTrack("hetsnps", hetMode)} chromoBins={chromoBins} range={allelicRange} />}
          {on("mutations") && <UnitTrack dataset={dataset} unit={group.graph} label={group.label} track="mutations" chromoBins={chromoBins} />}
          {cellTracks && memberSel.length > shownCells.length && (
            <Col span={24}>
              <Text type="secondary" data-pb-cell-tracks-more>{`showing ${shownCells.length} of ${memberSel.length} selected cells of ${group.label} here; all of them are in the Cell tracks panel below`}</Text>
            </Col>
          )}
          {shownCells.map((cellId) => (
            <Col span={24} key={`cell:${cellId}`} data-focus-cell-coverage={cellId} data-pb-cell={cellId}>
              <Row gutter={[16, 6]}>
                {cellTrackKeys.map((track) => (
                  <UnitTrack key={track} dataset={dataset} unit={cellId} label={cellId} track={track} chromoBins={chromoBins} range={track === "total" || track === "coverage" || track === "allelic" || track === "hetsnps" ? range : null} />
                ))}
              </Row>
            </Col>
          ))}
          {/* brief 94: the group's ATAC pool (signal, ATAC / CN with this graph, peaks) when the report has atac_groups.json */}
          {atacIndex && (
            <GroupAtacTracks
              entry={atacEntryFor(atacIndex, { group: group.id, unit: group.graph })}
              index={atacIndex}
              dataset={dataset}
              chromoBins={chromoBins}
              domains={domains}
              intervals={graph.status === "ok" ? graph.data?.intervals || null : null}
              ploidy={group.ploidy}
            />
          )}
        </Row>
      </div>
    </Col>
  );
}

/** A clicked cell whose group has no pseudobulk graph (or that is in no group): the cell's own graph and coverage. */
function CellBlock({ cellId, group, dataset, chromoBins, domains, color, trackPadding }) {
  const graph = useUnitTrack(dataset, cellId, "total", chromoBins) || LOADING;
  const cov = useUnitTrack(dataset, cellId, "coverage", chromoBins);
  const range = useMemo(() => {
    const g = graph.status === "ok" ? genomeOf(graph.data, chromoBins) : null;
    const c = cov?.status === "ok" && cov.data?.hasFit ? coverageInView(cov.data.dataPointsX, cov.data.dataPointsY1, domains) : null;
    return cellCnRange({ graphMax: graphMaxInView(g?.intervals, domains), coverage: c });
  }, [graph, cov, chromoBins, domains]);
  return (
    <Col span={24}>
      <div className="sc-cell-block" style={{ borderLeftColor: color }} data-group-block={`cell:${cellId}`} data-focus-cell={cellId} data-focus-group={group ? group.id : ""}>
        <div className="sc-cell-title">
          <Text strong>{`cell ${cellId}`}</Text>
          {group && <ColorTag color={color}>{group.label}</ColorTag>}
          <Text type="secondary">{group ? `${group.label}: no pseudobulk graph; the cell's own graph and coverage` : "in no group; the cell's own graph and coverage"}</Text>
        </div>
        <Row gutter={[16, 12]} style={trackPadding}>
          {graph.status !== "missing" && (
            <Col span={24}>
              <ScErrorBoundary resetKey={`${cellId}|g`}>
                <TrackPlot cellId={cellId} track="total" data={graph.data} status={graph.status} error={graph.error} chromoBins={chromoBins} commonRangeY={range} height={PLOT_HEIGHT} />
              </ScErrorBoundary>
            </Col>
          )}
          {cov?.status === "missing" ? (
            <Col span={24}>
              <Text type="secondary">coverage not available (no coverage.arrow for this cell)</Text>
            </Col>
          ) : (
            <Col span={24}>
              <ScErrorBoundary resetKey={`${cellId}|cov`}>
                <TrackPlot cellId={cellId} track="coverage" data={cov?.data} status={cov?.status || "loading"} error={cov?.error} chromoBins={chromoBins} commonRangeY={range} height={PLOT_HEIGHT} />
              </ScErrorBoundary>
            </Col>
          )}
        </Row>
      </div>
    </Col>
  );
}

/** The picked groups' pseudobulk graphs (+ coverage), below the heatmap (Both) or alone (Graphs); loaded on first show. */
export default function GroupGraphsPanel({ state }) {
  const dataset = useSelector((s) => s.Settings.dataset);
  const { chromoBins, domains } = useSelector((s) => s.Settings);
  const { cloneColors, plotInsets } = useSelector((s) => s.SingleCell);
  const patient = useSelector((s) => s.SingleCell.patient);
  const atacIndex = useGroupAtacIndex(dataset, patient?.caseReportId);
  // genome panels measure their width on mount / resize only
  useEffect(() => {
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    return () => cancelAnimationFrame(frame);
  }, [plotInsets.left, plotInsets.right, state.view]);
  // brief 102: pinned genes down the pseudobulk plots, as in the cell tracks panel (same nesting, same overlay)
  const rowRef = useRef(null);
  const [rowWidth, setRowWidth] = useState(0);
  const active = state.active && state.view !== "cells";
  useEffect(() => {
    const el = rowRef.current;
    if (!active || !el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setRowWidth(el.getBoundingClientRect().width - 16));
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);
  if (!active) return null;
  const byId = new Map(state.groups.map((g) => [g.id, g]));
  const fallback = !state.pick.length && !state.focus && state.firstWithGraph ? [state.firstWithGraph] : [];
  const withGraph = (state.pick.length ? state.pick : fallback).map((id) => byId.get(id)).filter((g) => g && g.graph);
  const shown = withGraph.slice(0, MAX_GROUPS); // brief 95: the ticked groups' graphs stacked (at most MAX_GROUPS)
  const noGraph = state.pick.map((id) => byId.get(id)).filter((g) => g && !g.graph);
  // brief 82: the clicked cell: its coverage under its group's block, or its own block when its group has no graph
  const focus = state.focus;
  const focusGroup = focus?.groupId ? byId.get(focus.groupId) : null;
  const focusInShown = Boolean(focus && focusGroup && focusGroup.graph && shown.some((g) => g.id === focusGroup.id));
  const anyGraph = state.groups.some((g) => g.graph);
  const trackPadding = {
    marginLeft: Math.max(0, plotInsets.left - TRACK_NESTING.left),
    marginRight: Math.max(0, plotInsets.right - TRACK_NESTING.right),
  };
  return (
    <Wrapper>
      <Card size="small" title={<span data-group-graphs-title>Pseudobulk genome graphs of the ticked groups</span>} data-group-graphs>
        <div style={{ position: "relative" }}>
        <PinnedGenesOverlay left={plotInsets.left + 50} width={Math.max(0, rowWidth - plotInsets.left - plotInsets.right - 100)} />
        <Row gutter={[16, 16]} ref={rowRef}>
          {!shown.length && !focus && (
            <Col span={24}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={anyGraph ? "Click a cell, or a group's label / colored bar, to show its pseudobulk graph and coverage; or tick groups above" : "Click a cell to show its own graph and coverage (this report's groups have no pseudobulk graphs)"}
              />
            </Col>
          )}
          {fallback.length > 0 && (
            <Col span={24}>
              <Text type="secondary" data-group-graphs-default>first group shown by default; tick groups above, or click a group's label / colored bar or a cell, to choose</Text>
            </Col>
          )}
          {(withGraph.length > shown.length || noGraph.length > 0) && (
            <Col span={24}>
              <Text type="secondary" data-group-graphs-note>
                {[
                  withGraph.length > shown.length ? `showing the first ${shown.length} of ${withGraph.length} ticked groups' graphs (untick some to see the others)` : null,
                  noGraph.length ? `${noGraph.length} ticked group${noGraph.length > 1 ? "s have" : " has"} no pseudobulk graph (${noGraph.slice(0, 4).map((g) => g.label).join(", ")}${noGraph.length > 4 ? ", ..." : ""})` : null,
                ].filter(Boolean).join("; ")}
              </Text>
            </Col>
          )}
          {shown.map((g) => (
            <GroupBlock key={g.id} group={g} dataset={dataset} chromoBins={chromoBins} domains={domains} color={cloneColors?.[g.label] || g.color} trackPadding={trackPadding} focusCell={focusInShown && focusGroup.id === g.id ? focus.cellId : null} atacIndex={atacIndex} />
          ))}
          {focus && !focusInShown && !(focusGroup && focusGroup.graph) && (
            <CellBlock key={`cell:${focus.cellId}`} cellId={focus.cellId} group={focusGroup} dataset={dataset} chromoBins={chromoBins} domains={domains} color={(focusGroup && (cloneColors?.[focusGroup.label] || focusGroup.color)) || "#999"} trackPadding={trackPadding} />
          )}
          {state.view === "graphs" && (
            <Col span={24}>
              <Alert type="info" showIcon message="Pseudobulks view: the heatmap is hidden; zoom with the navigation above (shared with the heatmap in Cells / Both)." />
            </Col>
          )}
        </Row>
        </div>
      </Card>
    </Wrapper>
  );
}
