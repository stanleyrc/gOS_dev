import React, { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button, Card, Checkbox, Radio, Select, Skeleton, Space, Tag, Typography } from "antd";
import AbHeatmap, { AXIS_H, TITLE_H } from "../../components/singleCell/graphAb/abHeatmap";
import AbCellTracks from "../../components/singleCell/graphAb/abCellTracks";
import AbSetSwitch from "../../components/singleCell/graphAb/abSetSwitch";
import { AbStrips, AbStripsLegend, AbStripsMenu, useAbStrips } from "../../components/singleCell/graphAb/abStrips";
import AbTable from "../../components/singleCell/graphAb/abTable";
import { useAbCells, useAbMatrix, useGraphAb } from "../../components/singleCell/graphAb/useGraphAb";
import PhylogenyCanvas from "../../components/singleCell/phylogenyCanvas";
import HeatmapLegend from "../../components/singleCell/heatmapLegend";
import GeneSearchBox from "../../components/genes/geneSearchBox";
import Wrapper from "../../components/singleCell/index.style";
import useContainerWidth from "../../components/singleCell/useContainerWidth";
import usePixelRatio from "../../components/singleCell/usePixelRatio";
import useCellLabels from "../../components/singleCell/useCellLabels";
import singleCellActions, { SC_MAX_TRACK_CELLS } from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import { baseReport, DEFAULT_BARS, DIFF_STEPS, ROW_FILTERS, abRows, byChange, cellsFromSearch, cellsToSearch, cnDiff, diffColorer, filterRows, layerNote, layerTag, placeDomain, placesFor, rescaled, rowFilterFromSearch, rowFilterToSearch, summaryLine, viewsFromSearch, viewsToSearch } from "../../helpers/singleCell/graphAb";
import { fieldLabel } from "../../helpers/singleCell/fieldLabels";
import { binLabel, chromosomeSpans, cnColorer, domainExtents, genomicColumnLookup, genomicTicks, normalizePalette, panDomain, wheelZoomFactor, zoomDomain } from "../../helpers/singleCell/matrix";

const { Text } = Typography;
const GAP = 8; // px between side-by-side windows
const PANEL_GAP = 14;
const setSearch = (fn) => {
  const { pathname, search, hash } = window.location;
  const next = fn(search);
  if (next !== search) window.history.replaceState(window.history.state, "", `${pathname}${next}${hash}`);
};
const linkSearch = window.location.search; // as the page was opened: a shared link's cells are applied once
let linkUsed = false;

/**
 * Graph A/B: the genome graphs in use (A) and the new ones (B) of the same cells, on the report's tree. Heat maps share
 * rows, window and color scale; a click on a cell stacks its coverage with both graphs.
 */
export default function SingleCellGraphAbTab() {
  const dispatch = useDispatch();
  const { dataset, chromoBins, domains, defaultDomain, genomeLength, zoomedByCmd } = useSelector((s) => s.Settings);
  const { patient, cells, cloneColors, selectedCellIds, palette, layout } = useSelector((s) => s.SingleCell);
  const genesState = useSelector((s) => s.Genes);
  const report = patient?.caseReportId;
  const data = useGraphAb(dataset, report);
  const matrix = useAbMatrix(data, chromoBins);
  const [boxRef, boxWidth] = useContainerWidth(1200);
  const pixelRatio = usePixelRatio();
  const cellLabels = useCellLabels();
  // cell names without the report prefix they all share
  const label = (id) => {
    const text = `${cellLabels.label(id)}`;
    const prefix = `${baseReport(report)}_`;
    return text.startsWith(prefix) ? text.slice(prefix.length).replace(/^_+/, "") : text;
  };
  const [views, setViews] = useState(() => viewsFromSearch(window.location.search));
  const [rowFilter, setRowFilter] = useState(() => rowFilterFromSearch(window.location.search));
  const changeRowFilter = (key) => {
    setRowFilter(key);
    setSearch((s) => rowFilterToSearch(s, key));
  };
  const [showCoverage, setShowCoverage] = useState(true);
  const [picked, setPicked] = useState([]);
  const [hover, setHover] = useState(null);

  const changeViews = (next) => {
    setViews(next);
    setSearch((s) => viewsToSearch(s, next));
  };

  /* ---- shared genome window ---- */
  const pending = useRef(null);
  const frame = useRef(null);
  useEffect(() => {
    pending.current = null;
  }, [domains]);
  useEffect(() => () => frame.current && cancelAnimationFrame(frame.current), []);
  const bounds = useMemo(() => [1, genomeLength || defaultDomain?.[1] || 1], [genomeLength, defaultDomain]);
  const go = (d) => dispatch(settingsActions.updateDomains(d));
  const change = (x, width, fn) => {
    const now = pending.current || domains;
    const ext = domainExtents(now, width, GAP);
    const k = ext.findIndex(([a, b]) => x >= a && x < b);
    if (k < 0) return;
    const next = [...now];
    next[k] = fn(now[k], ext[k]);
    pending.current = next;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (pending.current) go(pending.current);
    });
  };
  const onDrag = ({ dx, startX }, width) => change(startX, width, (d, [a, b]) => panDomain(d, (-dx * (d[1] - d[0])) / (b - a), bounds));
  const onWheelZoom = (e, width) => change(e.x, width, (d, [a, b]) => zoomDomain(d, d[0] + ((e.x - a) / (b - a)) * (d[1] - d[0]), wheelZoomFactor(e), bounds));
  const toChromosome = (c) => chromoBins[c] && go([[chromoBins[c].startPlace, chromoBins[c].endPlace]]);

  /* ---- rows: the tree's tips; selection is shared with the other tabs ---- */
  const tips = useMemo(() => (data.status === "ok" ? data.tree.leaves : []), [data]);
  const rowMap = useMemo(() => {
    if (data.status !== "ok") return [];
    const at = new Map(data.rows.map((id, k) => [id, k]));
    return tips.map((id) => at.get(id) ?? -1);
  }, [data, tips]);
  const cellById = useMemo(() => new Map(cells.map((c) => [c.cell_id, c])), [cells]);
  const cladeOf = (id) => cellById.get(id)?.clone_id ?? null;
  const selected = useMemo(() => new Set(selectedCellIds), [selectedCellIds]);
  const selectedRows = useMemo(() => new Set(tips.map((id, k) => (selected.has(id) ? k : -1)).filter((k) => k >= 0)), [tips, selected]);
  const select = (ids) => dispatch(singleCellActions.updateSelection(ids));
  const toggle = (id) => select(selected.has(id) ? selectedCellIds.filter((c) => c !== id) : [...selectedCellIds, id]);

  // selected cells in the URL: a shared link's cells first, then every change is written back
  const ready = data.status === "ok" && cells.length > 0;
  useEffect(() => {
    if (!ready) return;
    if (!linkUsed) {
      linkUsed = true;
      const known = new Set(tips);
      const linked = cellsFromSearch(linkSearch, report).filter((id) => known.has(id));
      if (linked.length && !selectedCellIds.length) {
        select(linked);
        return;
      }
    }
    setSearch((s) => cellsToSearch(s, report, selectedCellIds));
  }, [ready, report, tips, selectedCellIds]);

  const tracksRef = useRef(null);
  const toTracks = selectedCellIds.length > 0 && (
    <Button size="small" type="link" data-ab-totracks onClick={() => tracksRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
      {`Go to the tracks of the selected cells (${selectedCellIds.length})`}
    </Button>
  );

  /* ---- drawing ---- */
  const shownViews = views;
  const height = Math.max(320, Math.min(760, tips.length * 6));
  const treeW = 210;
  const n = shownViews.length;
  const stripRows = useMemo(
    () => tips.map((id) => { const c = data.ab.cells.get(id); return { id, A: c?.A || null, B: c?.B || null, normal: cellById.get(id)?.clone_id === "Normal" }; }),
    [tips, data, cellById]
  );
  const bars = Array.isArray(layout.abBars) ? layout.abBars : DEFAULT_BARS;
  const strips = useAbStrips({ rows: stripRows, bars, cellById, cells });
  const stripW = strips.width ? strips.width + PANEL_GAP : 0;
  const labelRise = Math.max(0, strips.labelHeight - TITLE_H); // the bar names reach above the titles of the heat maps
  const panelW = Math.max(120, Math.floor((boxWidth - treeW - stripW - PANEL_GAP * n) / Math.max(1, n)));
  const cols = useMemo(() => (matrix ? genomicColumnLookup(matrix.bins.index, domains, panelW * pixelRatio, GAP * pixelRatio).cols : null), [matrix, domains, panelW, pixelRatio]);
  const extents = useMemo(() => domainExtents(domains, panelW, GAP), [domains, panelW]);
  const axis = useMemo(() => chromosomeSpans(chromoBins || {}, extents), [chromoBins, extents]);
  const ticks = useMemo(() => genomicTicks(chromoBins || {}, extents), [chromoBins, extents]);
  const missingHex = normalizePalette(palette, palette?.preset).missing;
  const colorers = useMemo(() => {
    if (!matrix) return {};
    const cnColor = cnColorer(palette, "total");
    const diff = diffColorer(missingHex);
    const { A, B } = matrix.read;
    const layerB = tips.map((id) => data.ab.cells.get(id)?.B || null);
    return {
      A: (r, c) => cnColor(A(rowMap[r], c)),
      B: (r, c) => cnColor(B(rowMap[r], c)),
      D: (r, c) => diff(cnDiff(A(rowMap[r], c), B(rowMap[r], c), layerB[r])),
    };
  }, [matrix, palette, missingHex, rowMap, data, tips]);
  const marks = useMemo(() => {
    const out = [];
    picked.forEach((name) => {
      const i = (genesState.geneTitles || []).indexOf(name);
      if (i < 0) return;
      extents.forEach(([a, b, d]) => {
        const at = (g) => a + ((g - d[0]) / (d[1] - d[0])) * (b - a);
        if (genesState.genesEndPoint[i] >= d[0] && genesState.genesStartPoint[i] <= d[1]) out.push({ name, x0: Math.max(a, at(genesState.genesStartPoint[i])), x1: Math.min(b, at(genesState.genesEndPoint[i])) });
      });
    });
    return out;
  }, [picked, genesState, extents]);

  const rows = useMemo(
    () => (data.status === "ok" ? abRows(data.ab.cells, tips, (id) => cellById.get(id)?.clone_id ?? null) : []),
    [data, tips, cellById]
  );
  const tableRows = useMemo(() => byChange(filterRows(rows, rowFilter)), [rows, rowFilter]);
  const trackIds = useMemo(() => tips.filter((id) => selected.has(id)).slice(0, SC_MAX_TRACK_CELLS), [tips, selected]);
  const files = useAbCells(dataset, report, data.status === "ok" ? data.ab : null, trackIds, chromoBins);
  const graphLanes = ["A", "B"].filter((k) => views.includes(k));

  if (data.status === "loading") return <Skeleton active />;
  if (data.status !== "ok") {
    return <Alert type="info" showIcon message={`Graph comparison not available (${data.status === "missing" ? "no graph_ab.json has been exported for this patient" : data.error})`} />;
  }
  const { ab } = data;
  const { A: layerA, B: layerB } = ab.layers;
  const titles = { A: `A: ${layerA?.label || "in use"}`, B: `B: ${layerB?.label || "new"}`, D: "Difference (B - A)" };
  const places = placesFor(ab.patient || report, data.windows);
  const notInTree = [...ab.cells.keys()].filter((id) => !tips.includes(id)).length;
  const noB = rows.filter((r) => !r.B).length;
  const nRescaled = rows.filter((r) => rescaled(r.B)).length;

  return (
    <Wrapper>
      <Card size="small">
        <Space wrap size={[10, 6]} style={{ marginBottom: 8 }}>
          {layerTag(layerB) && <Tag color="orange" style={{ fontSize: 13, padding: "2px 8px" }} data-ab-status>{layerTag(layerB)}</Tag>}
          {layerNote(layerB) && <Text>{layerNote(layerB)}</Text>}
          {ab.updated && <Text type="secondary">Updated {ab.updated.replace("T", " ").slice(0, 16)}</Text>}
        </Space>
        <div style={{ marginBottom: 8 }}><AbSetSwitch dataset={dataset} report={report} /></div>
        <Space wrap size={[8, 6]} style={{ marginBottom: 8, display: "flex" }}>
          <Button size="small" onClick={() => defaultDomain && go([defaultDomain])}>Whole genome</Button>
          <Select size="small" style={{ width: 130 }} placeholder="Chromosome" value={null} onChange={toChromosome} options={Object.keys(chromoBins).map((c) => ({ value: c, label: `chr${c}` }))} />
          <GeneSearchBox picked={picked} onPicked={setPicked} />
          {places.map((p) => (
            <Button key={p.label} size="small" type="primary" ghost data-ab-place={p.label} onClick={() => { const d = placeDomain(p, chromoBins); if (d) go([d]); }}>
              {/^[0-9XY]+:/.test(p.label) ? `${p.label} Mb` : `${p.label} (${p.chr}:${+(p.start / 1e6).toFixed(1)}-${+(p.end / 1e6).toFixed(1)} Mb)`}
            </Button>
          ))}
        </Space>
        <div ref={boxRef} style={{ position: "relative" }}>
          <div style={{ display: "flex", gap: PANEL_GAP, paddingTop: labelRise }}>
            <div style={{ width: treeW, paddingTop: TITLE_H, flex: "none" }}>
              <PhylogenyCanvas
                layout={data.tree}
                nRows={tips.length}
                width={treeW}
                height={height}
                leafClones={tips.map(cladeOf)}
                cloneColors={cloneColors}
                selectedRows={selectedRows}
                hoverRow={hover?.row ?? null}
                pixelRatio={pixelRatio}
                onSelectRange={([a, b]) => select(tips.slice(a, b + 1))}
              />
              <div style={{ height: AXIS_H }} />
            </div>
            {strips.width > 0 && (
              <div style={{ marginTop: TITLE_H - strips.labelHeight, flex: "none" }}>
                <AbStrips
                  strips={strips}
                  rows={stripRows}
                  cellById={cellById}
                  height={height}
                  pixelRatio={pixelRatio}
                  onHover={({ row }) => setHover(row >= 0 ? { row, bars: true } : null)}
                  onLeave={() => setHover(null)}
                  onClick={(hit) => hit.row >= 0 && toggle(tips[hit.row])}
                />
              </div>
            )}
            {matrix && shownViews.map((k) => (
              <AbHeatmap
                key={k}
                id={k}
                title={titles[k]}
                width={panelW}
                height={height}
                nRows={tips.length}
                cols={cols}
                colorAt={colorers[k]}
                axis={axis}
                ticks={ticks}
                marks={marks}
                selected={selectedRows}
                pixelRatio={pixelRatio}
                wheelNeedsModifier={Boolean(zoomedByCmd)}
                onHover={(id, hit) => setHover(hit.row >= 0 ? hit : null)}
                onLeave={() => setHover(null)}
                onClick={(hit) => toggle(tips[hit.row])}
                onDrag={onDrag}
                onWheelZoom={onWheelZoom}
                onChromosome={toChromosome}
              />
            ))}
            {!n && <Text type="secondary" style={{ paddingTop: TITLE_H }}>Check A, B or the difference below to show a heat map.</Text>}
          </div>
          <div style={{ minHeight: 22, fontSize: 13 }} data-ab-readout>
            {hover && matrix && tips[hover.row] ? (() => {
              const id = tips[hover.row];
              if (hover.bars) {
                const { A, B } = ab.cells.get(id) || {};
                const own = strips.shown.filter((f) => !f.startsWith("ploidy") && f !== "clone_id").map((f) => `${fieldLabel(f)}: ${cellById.get(id)?.[f] ?? "not available"}`);
                return [`${label(id)}${cladeOf(id) ? ` (${cladeOf(id)})` : ""}`, `ploidy A ${A?.ploidy?.toFixed(2) ?? "not available"}, B ${B?.ploidy?.toFixed(2) ?? "not available"}${B?.note ? ` (${B.note})` : ""}`, ...own].join("; ");
              }
              const a = matrix.read.A(rowMap[hover.row], hover.col);
              const b = matrix.read.B(rowMap[hover.row], hover.col);
              const show = (v) => (Number.isFinite(v) ? v : "not available");
              const c = ab.cells.get(id);
              return `${label(id)}${cladeOf(id) ? ` (${cladeOf(id)})` : ""}, ${binLabel(matrix.bins.index, hover.col)}: A ${show(a)}, B ${show(b)}${Number.isFinite(b - a) ? `, difference ${cnDiff(a, b, c?.B) > 0 ? "+" : ""}${cnDiff(a, b, c?.B)}${rescaled(c?.B) ? ` at the scale of A (ploidy A ${c.A?.ploidy?.toFixed(1) ?? "n/a"}, B ${c.B.ploidy?.toFixed(1) ?? "n/a"})` : ""}` : ""}${c && !c.B ? `. No B graph: ${c.bMissing}` : ""}${c?.B?.note ? `. B: ${c.B.note}` : ""}`;
            })() : <Text type="secondary">Point at a cell for its CN in both graphs. Click cells to stack their coverage and graphs below; wheel to zoom, drag to move.</Text>}
            {toTracks}
          </div>
        </div>
        <Checkbox.Group value={views} onChange={changeViews} style={{ margin: "6px 0 8px" }} data-ab-views>
          {["A", "B", "D"].map((k) => <Checkbox key={k} value={k} data-ab-view={k} style={{ fontSize: 14 }}>{titles[k]}</Checkbox>)}
        </Checkbox.Group>
        <div style={{ marginBottom: 6 }}><AbStripsMenu strips={strips} bars={bars} onChange={(abBars) => dispatch(singleCellActions.updateLayout({ abBars }))} /></div>
        <AbStripsLegend strips={strips} />
        {(views.includes("A") || views.includes("B")) && <HeatmapLegend type="cn" palette={palette} cloneColors={cloneColors} />}
        {nRescaled > 0 && (
          <div data-ab-rescaled>
            <Text type="warning">{`In ${nRescaled} cells B was fitted at another ploidy than A (bold in the table): their B heat map is on the new scale; the difference compares them at the scale of A.`}</Text>
          </div>
        )}
        {views.includes("D") && (
          <div className="sc-legend-group" data-ab-diff-legend style={{ marginTop: 4 }}>
            <Text strong style={{ marginRight: 8 }}>Difference (B - A), CN</Text>
            {[...DIFF_STEPS, { color: missingHex, label: "no graph in A or B" }].map((s) => (
              <span key={s.label} style={{ marginRight: 10, whiteSpace: "nowrap" }}>
                <span style={{ display: "inline-block", width: 14, height: 12, background: s.color, border: "1px solid #bbb", marginRight: 4, verticalAlign: "-1px" }} />
                <Text type="secondary">{s.label}</Text>
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card size="small" style={{ marginTop: 10 }} title={<span data-ab-summary>{summaryLine(ab.summary)}</span>}>
        <div data-ab-scope><Text strong>Counts amplified DNA only, not arm-level CN.</Text></div>
        <Text type="secondary">
          {ab.summary?.rule ? `${ab.summary.rule} ` : ""}
          {noB > 0 ? `${noB} of the ${rows.length} cells on the tree have no B graph. ` : ""}
          {notInTree > 0 ? `${notInTree} cells of the export are not on the tree and are not listed.` : ""}
        </Text>
        <div style={{ margin: "6px 0" }}>
          <Radio.Group size="small" value={rowFilter} onChange={(e) => changeRowFilter(e.target.value)} data-ab-filter>
            {ROW_FILTERS.map((f) => <Radio.Button key={f.key} value={f.key}>{`${f.label} (${filterRows(rows, f.key).length})`}</Radio.Button>)}
          </Radio.Group>
          <Text type="secondary" style={{ marginLeft: 10 }}>Largest change of the depth error first; click a heading to sort.</Text>
          {toTracks}
        </div>
        <AbTable rows={tableRows} selected={selected} onToggle={toggle} nameOf={label} emptyText={`No cell in this group (${ROW_FILTERS.find((f) => f.key === rowFilter).label.toLowerCase()})`} />
      </Card>

      <div ref={tracksRef} style={{ scrollMarginTop: 100 }} />
      <Card
        size="small"
        style={{ marginTop: 10 }}
        title="Selected cells: coverage and both graphs"
        extra={
          <Space>
            <Checkbox.Group value={graphLanes} onChange={(on) => changeViews(["A", "B", "D"].filter((k) => (k === "D" ? views.includes(k) : on.includes(k))))} data-ab-lanes>
              {["A", "B"].map((k) => <Checkbox key={k} value={k}>{titles[k]}</Checkbox>)}
            </Checkbox.Group>
            <Checkbox checked={showCoverage} onChange={(e) => setShowCoverage(e.target.checked)}>Coverage</Checkbox>
            <Button size="small" disabled={!selectedCellIds.length} onClick={() => select([])}>Clear selection</Button>
          </Space>
        }
      >
        {!trackIds.length && <Text type="secondary">Click cells in the heat map or in the table.</Text>}
        {trackIds.length > 0 && <Text type="secondary">The panels of the Single-Cell tab, all in the window of the heat maps. The checkboxes A and B also show or hide the graphs here.</Text>}
        {selectedRows.size > SC_MAX_TRACK_CELLS && <div><Text type="warning">{`${selectedRows.size} cells selected; the first ${SC_MAX_TRACK_CELLS} in tree order are drawn.`}</Text></div>}
        {trackIds.map((id) => (
          <AbCellTracks
            key={id}
            cellId={id}
            name={label(id)}
            record={ab.cells.get(id) || { bMissing: "not in the export" }}
            files={files[id]}
            layers={ab.layers}
            shown={graphLanes}
            showCoverage={showCoverage}
            clade={cladeOf(id) != null ? { name: cladeOf(id), color: cloneColors[cladeOf(id)] } : null}
            onRemove={toggle}
          />
        ))}
      </Card>
    </Wrapper>
  );
}
