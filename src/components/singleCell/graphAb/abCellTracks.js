import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Alert, Button, Card, Col, Row, Space, Typography } from "antd";
import { CloseOutlined } from "@ant-design/icons";
import { TrackPlot, YMaxControl, toGenome } from "../cellTracksPanel";
import GeneTrack from "../../genes/geneTrack";
import ColorTag from "../colorTag";
import useContainerWidth from "../useContainerWidth";
import { cellCnRange, coverageInView, effectiveRange, graphMaxInView } from "../../../helpers/singleCell/cellYScale";
import { rescaled } from "../../../helpers/singleCell/graphAb";

const { Text } = Typography;
const PANEL_FRAME = 27; // px a track panel's card takes from its width (GenomePanel, ScatterPlotPanel)

/**
 * One cell, with the Single-Cell tab's own panels at full width: genes, coverage, graph A and graph B under each other,
 * in the shared genome window and on one CN axis (its top covers both graphs, so hiding one does not rescale the other).
 */
export default function AbCellTracks({ cellId, name, record, files, layers, shown, showCoverage, clade, onRemove }) {
  const { chromoBins, domains } = useSelector((s) => s.Settings);
  const [boxRef, width] = useContainerWidth(1200);
  const [manualTop, setManualTop] = useState(0);
  const graphs = { A: files?.A?.status === "ok" ? files.A.data : null, B: files?.B?.status === "ok" ? files.B.data : null };
  const { scale } = record.B || { scale: 1 };
  const other = rescaled(record.B);
  const fileCov = files?.coverage;
  const covOnB = other && record.B.covOnB;
  // `cov` is on the CN scale of graph A
  const cov = useMemo(() => (covOnB && fileCov?.status === "ok" && fileCov.data.hasFit ? { ...fileCov, data: { ...fileCov.data, dataPointsY1: Array.from(fileCov.data.dataPointsY1, (v) => v / scale) } } : fileCov), [covOnB, fileCov, scale]);

  const range = useMemo(() => {
    const tops = [graphs.A, graphs.B].filter(Boolean).map((g) => graphMaxInView(toGenome(g, chromoBins).intervals, domains)).filter((v) => v != null);
    const d = cov?.status === "ok" && cov.data.hasFit ? cov.data : null;
    return cellCnRange({ graphMax: tops.length ? Math.max(...tops) : null, coverage: d ? coverageInView(d.dataPointsX, d.dataPointsY1, domains) : null });
  }, [graphs.A, graphs.B, cov, chromoBins, domains]);
  const commonRangeY = useMemo(() => effectiveRange(range, manualTop), [range, manualTop]);
  // coverage on the CN scale of a graph B that was fitted at another ploidy
  const scaledCov = useMemo(() => (other && cov?.status === "ok" && cov.data.hasFit ? { ...cov.data, dataPointsY1: Array.from(cov.data.dataPointsY1, (v) => v * scale) } : null), [other, scale, cov]);

  // the panels measure their width on mount and on window resize only
  useEffect(() => {
    const frame = requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    return () => cancelAnimationFrame(frame);
  }, [width]);

  const plot = { cellId, chromoBins, commonRangeY, drawAlways: true };
  const graph = (k) => {
    const title = `Graph ${k}: ${layers[k]?.label || k}${k === "B" && record.same ? " (same graph as A)" : ""}${k === "B" && record.B?.note ? ` (${record.B.note})` : ""}${k === "B" && other ? ` (CN scale ${scale.toFixed(2)} times that of A)` : ""} · ${name}`;
    if (!record[k]) return <Alert type="info" showIcon data-ab-missing={k} message={`Graph ${k}: not available (${k === "B" || !record.B ? record.bMissing : "no graph in the export"})`} />;
    return <TrackPlot {...plot} track="total" title={title} data={graphs[k]} status={files?.[k]?.status || "loading"} error={files?.[k]?.error} />;
  };
  return (
    <div className="sc-cell-block" style={{ borderLeftColor: clade?.color }} data-ab-cell={cellId}>
      <div className="sc-cell-title">
        <Text strong title={cellId}>{name}</Text>
        {clade && <ColorTag color={clade.color}>{clade.name}</ColorTag>}
        <Space size={4}>
          <YMaxControl range={commonRangeY} manual={manualTop > 0} onChange={setManualTop} label="CN axis maximum, all tracks of this cell" resetLabel="Automatic CN axis" />
          <Button size="small" type="text" icon={<CloseOutlined />} aria-label="Remove cell" onClick={() => onRemove(cellId)} />
        </Space>
      </div>
      <div ref={boxRef}>
        <Row gutter={[0, 12]}>
          <Col span={24}>
            <Card size="small" data-ab-genes>
              <GeneTrack width={Math.max(100, width - PANEL_FRAME)} domains={domains} denseControls trimCollapsed exportName="graph-ab-genes" />
            </Card>
          </Col>
          {showCoverage && <Col span={24}><TrackPlot {...plot} track="coverage" title={`Coverage · ${name}`} data={cov?.data} status={cov?.status || "loading"} error={cov?.error} /></Col>}
          {shown.map((k) => <Col span={24} key={k} data-ab-graph={k}>{graph(k)}</Col>)}
          {showCoverage && scaledCov && shown.includes("B") && (
            <Col span={24}><TrackPlot {...plot} track="coverage" data={scaledCov} title={`Coverage times ${scale.toFixed(2)}, the CN scale of graph B · ${name}`} /></Col>
          )}
        </Row>
      </div>
    </div>
  );
}
