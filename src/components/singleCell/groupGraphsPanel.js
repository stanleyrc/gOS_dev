import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Card, Checkbox, Col, Empty, Row, Segmented, Select, Space, Tooltip, Typography } from "antd";
import { TrackPlot } from "./cellTracksPanel";
import ColorTag from "./colorTag";
import ScErrorBoundary from "./errorBoundary";
import Wrapper from "./index.style";
import { loadCellTrack } from "../../redux/singleCell/loaders";
import { dataToGenome } from "../../helpers/utility";
import { cellCnRange, coverageInView, graphMaxInView } from "../../helpers/singleCell/cellYScale";
import {
  COVERAGE_AUTO_BYTES,
  MAX_GROUPS,
  VIEWS,
  formatBytes,
  groupIdOfSummary,
  readGroupPick,
  readGroupView,
  writeGroupState,
} from "../../helpers/singleCell/groupGraphs";

const { Text } = Typography;
const PLOT_HEIGHT = 160;
// the cell tracks panel's nesting (card padding, row gutter, block border / padding), so the plots line up with the heatmap
const TRACK_NESTING = { left: 35, right: 21 };
const VIEW_LABELS = { cells: "Cells", graphs: "Graphs", both: "Both" };

/**
 * View (cells | graphs | both) and picked groups of a report with cell groups (brief 74), kept in the URL
 * (?view=, ?group=). A click on a group's summary row in the heatmap adds that group (and opens Both from Cells).
 */
export function useGroupGraphState() {
  const groups = useSelector((s) => s.SingleCell.groups);
  const patient = useSelector((s) => s.SingleCell.patient);
  const selected = useSelector((s) => s.SingleCell.selectedCellIds);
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
  // graphs / both without a pick: the first group
  useEffect(() => {
    if (view !== "cells" && ids.length && !pick.length) setPickState([ids[0]]);
  }, [view, ids, pick.length]);
  const setView = useCallback((v) => setViewState(VIEWS.includes(v) ? v : "cells"), []);
  const setPick = useCallback((p) => setPickState([...new Set(p)].slice(-MAX_GROUPS)), []);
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
  return { active: ids.length > 0 && Boolean(patient), groups: groups || [], view, setView, pick, setPick };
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

function GroupBlock({ group, dataset, chromoBins, domains, color, trackPadding }) {
  const [graph, setGraph] = useState({ status: "loading" });
  const [cov, setCov] = useState(null);
  const big = Number(group.coverage_bytes) > COVERAGE_AUTO_BYTES;
  const [showCov, setShowCov] = useState(Boolean(group.coverage) && !big);
  useEffect(() => {
    let alive = true;
    setGraph({ status: "loading" });
    loadCellTrack(dataset, group.graph, "total", chromoBins).then((r) => alive && setGraph(r));
    return () => {
      alive = false;
    };
  }, [dataset, group.graph, chromoBins]);
  useEffect(() => {
    if (!showCov || !group.coverage) return undefined;
    let alive = true;
    setCov({ status: "loading" });
    loadCellTrack(dataset, group.graph, "coverage", chromoBins).then((r) => alive && setCov(r));
    return () => {
      alive = false;
    };
  }, [showCov, dataset, group.graph, group.coverage, chromoBins]);
  const range = useMemo(() => {
    const g = graph.status === "ok" ? genomeOf(graph.data, chromoBins) : null;
    const c = showCov && cov?.status === "ok" && cov.data?.hasFit ? coverageInView(cov.data.dataPointsX, cov.data.dataPointsY1, domains) : null;
    return cellCnRange({ graphMax: graphMaxInView(g?.intervals, domains), coverage: c });
  }, [graph, cov, showCov, chromoBins, domains]);
  return (
    <Col span={24}>
      <div className="sc-cell-block" style={{ borderLeftColor: color }} data-group-block={group.id}>
        <div className="sc-cell-title">
          <Text strong>{`${group.label} pseudobulk`}</Text>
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
  // genome panels measure their width on mount / resize only
  useEffect(() => {
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    return () => cancelAnimationFrame(frame);
  }, [plotInsets.left, plotInsets.right, state.view]);
  if (!state.active || state.view === "cells") return null;
  const byId = new Map(state.groups.map((g) => [g.id, g]));
  const shown = state.pick.map((id) => byId.get(id)).filter((g) => g && g.graph);
  const trackPadding = {
    marginLeft: Math.max(0, plotInsets.left - TRACK_NESTING.left),
    marginRight: Math.max(0, plotInsets.right - TRACK_NESTING.right),
  };
  return (
    <Wrapper>
      <Card size="small" title={<span data-group-graphs-title>Pseudobulk genome graphs of the picked groups</span>} data-group-graphs>
        <Row gutter={[16, 16]}>
          {!shown.length && (
            <Col span={24}>
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Pick a group (up to 3) above, or click a group's summary row in the heatmap" />
            </Col>
          )}
          {shown.map((g) => (
            <GroupBlock key={g.id} group={g} dataset={dataset} chromoBins={chromoBins} domains={domains} color={cloneColors?.[g.label] || g.color} trackPadding={trackPadding} />
          ))}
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
