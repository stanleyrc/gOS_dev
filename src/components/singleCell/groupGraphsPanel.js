import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button, Card, Checkbox, Col, Empty, Row, Segmented, Space, Tag, Tooltip, Typography } from "antd";
import singleCellActions from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import useCovQc from "./useCovQc";
import { TrackPlot } from "./cellTracksPanel";
import ColorTag from "./colorTag";
import ScErrorBoundary from "./errorBoundary";
import Wrapper from "./index.style";
import { loadCellTrack } from "../../redux/singleCell/loaders";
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

function GroupBlock({ group, dataset, chromoBins, domains, color, trackPadding, focusCell = null, atacIndex = null }) {
  // brief 82: coverage on by default (graph and coverage requests start together); the checkbox hides it
  const [showCov, setShowCov] = useState(Boolean(group.coverage));
  const graph = useUnitTrack(dataset, group.graph, "total", chromoBins) || LOADING;
  const cov = useUnitTrack(dataset, group.graph, "coverage", chromoBins, showCov && Boolean(group.coverage));
  const range = useMemo(() => {
    const g = graph.status === "ok" ? genomeOf(graph.data, chromoBins) : null;
    const c = showCov && cov?.status === "ok" && cov.data?.hasFit ? coverageInView(cov.data.dataPointsX, cov.data.dataPointsY1, domains) : null;
    return cellCnRange({ graphMax: graphMaxInView(g?.intervals, domains), coverage: c });
  }, [graph, cov, showCov, chromoBins, domains]);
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
          {group.coverage ? (
            <Checkbox checked={showCov} onChange={(e) => setShowCov(e.target.checked)}>
              {`coverage${group.coverage_bytes ? ` (${formatBytes(Number(group.coverage_bytes))})` : ""}`}
            </Checkbox>
          ) : (
            <Text type="secondary">coverage not available (no coverage.arrow)</Text>
          )}
        </div>
        <Row gutter={[16, 12]} style={trackPadding}>
          <Col span={24}>
            <ScErrorBoundary resetKey={group.graph}>
            <TrackPlot cellId={group.label} track="total" data={graph.data} status={graph.status} error={graph.error} chromoBins={chromoBins} commonRangeY={range} height={PLOT_HEIGHT} />
            </ScErrorBoundary>
          </Col>
          {showCov && (
            <Col span={24}>
              <ScErrorBoundary resetKey={`${group.graph}|cov`}>
            <TrackPlot cellId={group.label} track="coverage" data={cov?.data} status={cov?.status || "loading"} error={cov?.error} chromoBins={chromoBins} commonRangeY={range} height={PLOT_HEIGHT} />
            </ScErrorBoundary>
            </Col>
          )}
          {focusCell && <CellCoverage cellId={focusCell} dataset={dataset} chromoBins={chromoBins} commonRangeY={range} />}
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

/** The clicked cell's own coverage (CN scale) under its group's tracks; a short note when the cell has none. */
function CellCoverage({ cellId, dataset, chromoBins, commonRangeY }) {
  const cov = useUnitTrack(dataset, cellId, "coverage", chromoBins);
  if (cov?.status === "missing") {
    return (
      <Col span={24}>
        <Text type="secondary" data-focus-cell-coverage="missing">{`cell ${cellId}: coverage not available (no coverage.arrow for this cell)`}</Text>
      </Col>
    );
  }
  return (
    <Col span={24} data-focus-cell-coverage={cellId}>
      <ScErrorBoundary resetKey={`${cellId}|cov`}>
        <TrackPlot cellId={cellId} track="coverage" data={cov?.data} status={cov?.status || "loading"} error={cov?.error} chromoBins={chromoBins} commonRangeY={commonRangeY} height={PLOT_HEIGHT} />
      </ScErrorBoundary>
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
  if (!state.active || state.view === "cells") return null;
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
        <Row gutter={[16, 16]}>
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
      </Card>
    </Wrapper>
  );
}
