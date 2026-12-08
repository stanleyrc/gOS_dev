import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Card, Checkbox, Col, Empty, Row, Segmented, Select, Space, Tooltip, Typography } from "antd";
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
  groupOfCell,
  readGroupPick,
  readGroupView,
  writeGroupState,
} from "../../helpers/singleCell/groupGraphs";

const { Text } = Typography;
const PLOT_HEIGHT = 160;
const LOADING = { status: "loading" }; // one object, so memoized ranges do not recompute every render
// the cell tracks panel's nesting (card padding, row gutter, block border / padding), so the plots line up with the heatmap
const TRACK_NESTING = { left: 35, right: 21 };
const VIEW_LABELS = { cells: "Cells", graphs: "Graphs", both: "Both" };

/**
 * View (cells | graphs | both) and picked groups of a report with cell groups (brief 74), kept in the URL
 * (?view=, ?group=). A click on a group's summary row in the heatmap adds that group (and opens Both from Cells).
 * Brief 82: Both is the default; a click on a cell (Both / Graphs) focuses it: its group's pseudobulk graph + coverage
 * replace the picked groups (same group: nothing reloads), with the cell's own coverage below; a cell whose group has
 * no graph (or no group) shows the cell's own graph and coverage. Hovering a cell row prefetches its group's files.
 */
export function useGroupGraphState() {
  const groups = useSelector((s) => s.SingleCell.groups);
  const patient = useSelector((s) => s.SingleCell.patient);
  const selected = useSelector((s) => s.SingleCell.selectedCellIds);
  const hovered = useSelector((s) => s.SingleCell.hoveredCellId);
  const dataset = useSelector((s) => s.Settings.dataset);
  const chromoBins = useSelector((s) => s.Settings.chromoBins);
  const [focus, setFocus] = useState(null); // { cellId, groupId } of the last clicked cell (brief 82)
  const ids = useMemo(() => (groups || []).map((g) => g.id), [groups]);
  const [view, setViewState] = useState(() => readGroupView(typeof window !== "undefined" ? window.location.search : ""));
  const [pick, setPickState] = useState(() => readGroupPick(typeof window !== "undefined" ? window.location.search : ""));
  // a link's ?group= applies once the groups are known (unknown ids dropped)
  useEffect(() => {
    if (ids.length) setPickState((p) => p.filter((id) => ids.includes(id)));
  }, [ids]);
  useEffect(() => {
    if (!ids.length) return;
    try {
      const next = writeGroupState(window.location.search, { view, pick });
      if (next !== window.location.search) window.history.replaceState(window.history.state, "", `${window.location.pathname}${next}${window.location.hash}`);
    } catch (e) {
      // no history (tests)
    }
  }, [view, pick, ids.length]);
  // graphs / both without a pick (and no focused cell): the first group with a graph
  const firstWithGraph = useMemo(() => (groups || []).find((g) => g.graph)?.id || null, [groups]);
  useEffect(() => {
    if (view !== "cells" && firstWithGraph && !pick.length && !focus) setPickState([firstWithGraph]);
  }, [view, firstWithGraph, pick.length, focus]);
  const setView = useCallback((v) => setViewState(VIEWS.includes(v) ? v : "cells"), []);
  const setPick = useCallback((p) => setPickState([...new Set(p)].slice(-MAX_GROUPS)), []);
  // brief 82: cell clicks (the newest cell of the selection)
  const prevSel = useRef([]);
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
    if (g && g.graph) setPickState((p) => (p.length === 1 && p[0] === g.id ? p : [g.id]));
    else setPickState((p) => (p.length ? [] : p));
  }, [selected, ids, groups]);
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
    setPickState((p) => [...new Set([...p, ...added])].slice(-MAX_GROUPS));
    setViewState((v) => (v === "cells" ? "both" : v));
  }, [selected, ids]);
  return { active: ids.length > 0 && Boolean(patient), groups: groups || [], view, setView, pick, setPick, focus };
}

/** The view switch and group picker (above the heatmap). */
export function GroupViewBar({ state }) {
  const cloneColors = useSelector((s) => s.SingleCell.cloneColors);
  if (!state.active) return null;
  const { groups, view, setView, pick, setPick } = state;
  return (
    <Space wrap size={[12, 4]} className="sc-group-view-bar" data-group-view-bar>
      <Tooltip title="Cells: the per-cell CN heatmap. Graphs: the picked groups' pseudobulk genome graphs (and coverage). Both: the heatmap with the graphs below, on the same locus. Click a group's summary row (top of its block) to add it.">
        <Text strong>Groups</Text>
      </Tooltip>
      <Segmented size="small" value={view} onChange={setView} options={VIEWS.map((v) => ({ value: v, label: VIEW_LABELS[v] }))} data-group-view />
      <Select
        size="small"
        mode="multiple"
        style={{ minWidth: 240 }}
        placeholder={`pseudobulk graphs (up to ${MAX_GROUPS})`}
        value={pick}
        onChange={setPick}
        maxTagCount={MAX_GROUPS}
        options={groups.map((g) => ({
          value: g.id,
          disabled: !g.graph || (pick.length >= MAX_GROUPS && !pick.includes(g.id)),
          label: (
            <span>
              <span style={{ display: "inline-block", width: 9, height: 9, marginRight: 5, background: cloneColors?.[g.label] || g.color || "#999" }} />
              {`${g.label} · ${g.n_cells ?? g.cells.length} cells`}
            </span>
          ),
        }))}
        data-group-pick
      />
    </Space>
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
  const shown = state.pick.map((id) => byId.get(id)).filter((g) => g && g.graph);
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
      <Card size="small" title={<span data-group-graphs-title>Pseudobulk genome graphs of the picked groups</span>} data-group-graphs>
        <Row gutter={[16, 16]}>
          {!shown.length && !focus && (
            <Col span={24}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={anyGraph ? "Click a cell to show its group's pseudobulk graph and coverage, or pick a group (up to 3) above" : "Click a cell to show its own graph and coverage (this report's groups have no pseudobulk graphs)"}
              />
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
              <Alert type="info" showIcon message="Graphs view: the heatmap is hidden; zoom with the navigation above (shared with the heatmap in Cells / Both)." />
            </Col>
          )}
        </Row>
      </Card>
    </Wrapper>
  );
}
