import React, { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Alert, Button, Card, Col, Collapse, Empty, Row, Segmented, Select, Slider, Space, Typography } from "antd";
import { BranchesOutlined, ClusterOutlined, NodeExpandOutlined } from "@ant-design/icons";
import SingleCellWrapper from "../../components/singleCell/index.style";
import HelpDrawer from "../../components/singleCell/helpDrawer";
import ScErrorBoundary from "../../components/singleCell/errorBoundary";
import ScEventModal from "../../components/singleCell/scEventModal";
import CellHeatmapPanel from "../../components/singleCell/cellHeatmapPanel";
import CellTracksPanel from "../../components/singleCell/cellTracksPanel";
import CellIgvPanel from "../../components/singleCell/cellIgvPanel";
import GenesPlot from "../../components/genesPlotHiglass";
import HoverLine from "../../components/hoverLine";
import TracksLegendPanel from "../../components/tracksLegendPanel";
import useWalks from "../../components/singleCell/ecdna/useWalks";
import WalkPicker from "../../components/singleCell/ecdna/walkPicker";
import WalkTable from "../../components/singleCell/ecdna/walkTable";
import WalksPlot from "../../components/singleCell/ecdna/walksPlot";
import WalkDiagram from "../../components/singleCell/ecdna/walkDiagram";
import WalkContainmentCard from "../../components/singleCell/ecdna/walkContainmentCard";
import WalkTreeBars from "../../components/singleCell/ecdna/walkTreeBars";
import WalkCooccurrence from "../../components/singleCell/ecdna/walkCooccurrence";
import { PeelBanner, RecoverySummary, WalkSetSelector, usePeelSource, useWalkFileSource } from "../../components/singleCell/ecdna/walkSetControls";
import { loadCohortExport } from "../../components/singleCell/cohort/useCohortExport";
import WalkSetCompareCard from "../../components/singleCell/ecdna/walkSetCompareCard";
import CnStateCard from "../../components/singleCell/ecdna/cnStateCard";
import DisplayMenu from "../../components/singleCell/ecdna/displayMenu";
import singleCellActions from "../../redux/singleCell/actions";
import useTreeView from "../../components/singleCell/useTreeView";
import useContainerWidth from "../../components/singleCell/useContainerWidth";
import settingsActions from "../../redux/settings/actions";
import { toGlobal, walkFamilies, walkFootprint } from "../../helpers/singleCell/walks";
import { defaultFocusWalk } from "../../helpers/singleCell/walkPanels";
import { shortLabel } from "../../helpers/singleCell/walkPlotState";
import WalksLegend from "../../components/singleCell/ecdna/walksLegend";
import HintLine, { Provenance } from "../../components/singleCell/hintLine";
import { SC_GUTTER } from "../../components/singleCell/density";
import { linkAppliesTo, readDeepLink, readViewLink, walkIdsForLabels } from "../../helpers/singleCell/deepLink";
import { isRegenSet, pairWalkSets, parseWalkset, peelSourceWithCopies, recoveryMap, regenSetFile, regenSetLabel, regenSetsFor, withWalkset } from "../../helpers/singleCell/walkSetCompare";
import { subscribeEvidence, takeEvidence } from "../../helpers/singleCell/evidenceFocus";

const { Text } = Typography;
const PADS = [5e4, 1e5, 2.5e5, 5e5, 1e6, 2e6];
const padLabel = (p) => (p >= 1e6 ? `${p / 1e6} Mb` : `${p / 1e3} kb`);
const GENES_H = 76;
const NAV_H = 236;
// a ?location= in the URL the page was opened with on this tab wins over the walks' own regions
const OPENED_WITH = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
const linkedLocation = () => (OPENED_WITH.get("tab") === "14" && OPENED_WITH.get("location") ? OPENED_WITH.get("location") : null);

/** Padded, merged genomic domains covering the given walks (at most six panels). */
function walksDomains(walks, chromoBins, pad) {
  const ranges = walks
    .flatMap((w) => walkFootprint(w))
    .map((r) => ({ chromosome: r.chromosome, start: r.start - pad, end: r.end + pad }))
    .sort((a, b) => `${a.chromosome}`.localeCompare(`${b.chromosome}`, undefined, { numeric: true }) || a.start - b.start);
  const merged = [];
  ranges.forEach((r) => {
    const last = merged[merged.length - 1];
    if (last && last.chromosome === r.chromosome && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  });
  return merged
    .map((r) => {
      const bin = chromoBins?.[r.chromosome];
      if (!bin) return null;
      return [Math.max(bin.startPlace, Math.round(toGlobal(chromoBins, r.chromosome, r.start))), Math.min(bin.endPlace, Math.round(toGlobal(chromoBins, r.chromosome, r.end)))];
    })
    .filter((d) => d && d[1] > d[0])
    .slice(0, 6);
}

/**
 * ecDNA / amplicon walks of the open patient: pick walks (grouped into
 * families of nested variants), see them all at once as a PGV-style walk
 * plot with the genes track, aligned over the single-cell heatmap on the
 * same genomic axis; then their copies along the phylogeny, how they nest,
 * co-occurrence in cells and CN vs CN.
 */
export default function SingleCellEcdnaTab() {
  const { t } = useTranslation("common");
  const dispatch = useDispatch();
  const { order } = useTreeView();
  const cellsAll = useSelector((s) => s.SingleCell.cells);
  const patient = useSelector((s) => s.SingleCell.patient?.caseReportId);
  const insets = useSelector((s) => s.SingleCell.plotInsets);
  // nesting / co-occurrence / copies-vs-copies: folded away until the user opens them (remembered)
  const relationsOpen = useSelector((s) => !!s.SingleCell.layout?.walkRelationsOpen);
  const { chromoBins, domains } = useSelector((s) => s.Settings);
  const genes = useSelector((s) => s.Genes) || {};
  const genesList = genes.list || [];
  const cellIds = useMemo(() => (order.length ? order : cellsAll.map((c) => c.cell_id)), [order, cellsAll]);
  // walk set: curated walks.json (default), proposed Peel v4 walks (walks_peel_v4.json) or both side by side; kept in ?walkset=
  const [walkset, setWalksetState] = useState(() => parseWalkset(typeof window === "undefined" ? "" : window.location.search));
  const [peelCopies, setPeelCopies] = useState("free");
  const peelRaw = usePeelSource(true, patient);
  const peelSource = useMemo(() => peelSourceWithCopies(peelRaw, peelCopies), [peelRaw, peelCopies]);
  const recovery = useMemo(() => (peelRaw.status === "ok" ? recoveryMap(peelRaw.data) : null), [peelRaw]);
  const curatedSource = useSelector((s) => s.SingleCell.walks);
  // regenerated walk sets (walks_regen_*.json): the ones the cohort walk index lists for this report, plus ?walkset=
  const regenFile = regenSetFile(walkset);
  const regenRaw = useWalkFileSource(Boolean(regenFile), patient, regenFile);
  const dataset = useSelector((s) => s.Settings.dataset);
  const [regenSets, setRegenSets] = useState([]);
  useEffect(() => {
    if (!dataset || !patient) return undefined;
    let active = true;
    loadCohortExport(dataset, "walks_index.json")
      .then((d) => active && setRegenSets(regenSetsFor(d?.rows || [], patient)))
      .catch(() => active && setRegenSets([]));
    return () => {
      active = false;
    };
  }, [dataset, patient]);
  const setWalkset = (v) => {
    setWalksetState(v);
    try {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${withWalkset(window.location.search, v)}${window.location.hash}`);
    } catch (e) {
      // URL persistence is a convenience only
    }
  };
  const { status, all, measured, filtered, filters, setFilters, colorOf, byId, idMatch } = useWalks(cellIds, walkset === "peel_v4" ? peelSource : regenFile ? regenRaw : null);
  const [selected, setSelected] = useState([]);
  const [focus, setFocus] = useState(null);
  // walk ids repeat between sets: start the selection afresh when the set changes
  useEffect(() => {
    setSelected([]);
    setFocus(null);
  }, [walkset]);
  // walks opened by ?walk= stay drawn even when the walk filters would hide them
  const pinnedIds = useRef(new Set());
  const [pad, setPad] = useState(2.5e5);
  const [colorBy, setColorBy] = useState("walk");
  const [laneHeight, setLaneHeight] = useState(18);
  // per-cell y-axis: amplified cells would otherwise flatten every other cell's CN
  const [yScaleMode, setYScaleMode] = useState(() => readViewLink().yScale || "cell");
  const [showTable, setShowTable] = useState(false);
  const [chipHover, setChipHover] = useState(null); // walk hovered among the chips, marked in the plot
  const [genesRef, genesWidth] = useContainerWidth(1200);

  const families = useMemo(() => walkFamilies(filtered), [filtered]);
  // ?walk=<label>,<label> draws those walks and highlights the first, once per patient
  const linkedFor = useRef(null);
  useEffect(() => {
    if (!all.length || linkedFor.current === patient) return;
    linkedFor.current = patient;
    const link = readDeepLink();
    const ids = linkAppliesTo(link, patient) ? walkIdsForLabels(all, link.walks) : [];
    if (!ids.length) return;
    pinnedIds.current = new Set(ids);
    setSelected(ids);
    setFocus(ids[0]);
  }, [all, patient]);
  // walks queued by a vignette's "ecDNA walks" chip: draw them and highlight the first
  useEffect(() => {
    if (!all.length) return undefined;
    const apply = () => {
      const req = takeEvidence("walks", patient);
      const ids = req ? walkIdsForLabels(all, req.walks || []) : [];
      if (!ids.length) return;
      setSelected(ids);
      setFocus(ids[0]);
    };
    apply();
    return subscribeEvidence(apply);
  }, [all, patient]);
  useEffect(() => {
    if (!filtered.length) return;
    setSelected((prev) => {
      const kept = prev.filter((id) => filtered.some((w) => w.id === id) || pinnedIds.current.has(id));
      if (kept.length) return kept;
      // default: every walk in a family that holds a curated walk (the species and its variants)
      const fams = walkFamilies(filtered).filter((fam) => fam.some((w) => w.curated));
      const pick = fams.length ? fams.flat() : filtered.slice(0, 6);
      return pick.slice(0, 24).map((w) => w.id);
    });
    setFocus((f) => (f && filtered.some((w) => w.id === f) ? f : null));
  }, [filtered]);
  const shown = useMemo(() => selected.map((id) => filtered.find((w) => w.id === id) || byId.get(id)).filter(Boolean), [selected, filtered, byId]);
  const shownFamilies = useMemo(() => walkFamilies(shown), [shown]);
  // the highlight only applies to a drawn walk: unticking (or filtering out) the highlighted walk clears it,
  // otherwise every lane would stay faded with nothing highlighted
  const activeFocus = focus && shown.some((w) => w.id === focus) ? focus : null;
  useEffect(() => {
    if (focus && !activeFocus) setFocus(null);
  }, [focus, activeFocus]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setFocus(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // the heatmap takes no props: keep its element stable so hovering chips / lanes never re-renders it
  const heatmap = useMemo(() => <CellHeatmapPanel />, []);

  // Compare draws every walk on the shared genome axis: open it on the footprints of the curated/peel pairs
  const compareZoom = useRef(null);
  const compareZoomedFor = useRef(null);
  useEffect(() => {
    if (walkset !== "compare") {
      compareZoomedFor.current = null;
      return;
    }
    const src = compareZoom.current;
    if (!chromoBins || peelSource?.status !== "ok" || compareZoomedFor.current === patient) return;
    const rows = pairWalkSets(src?.curated?.data?.walks || [], peelSource.data?.walks || [], [...recoveryMap(peelSource.data).values()]);
    let ws = rows.filter((r) => r.peel && r.curated).flatMap((r) => [r.peel, r.curated]);
    if (!ws.length) ws = rows.flatMap((r) => [r.peel, r.curated]).filter(Boolean);
    const ds = walksDomains(ws, chromoBins, pad);
    compareZoomedFor.current = patient;
    if (ds.length) dispatch(settingsActions.updateDomains(ds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkset, chromoBins, peelSource, patient]);
  // open on the ticked walks' regions once per patient; afterwards the view is the user's
  const zoomedFor = useRef(null);
  const zoomToShown = (ws = shown) => {
    const ds = walksDomains(ws, chromoBins, pad);
    if (ds.length) dispatch(settingsActions.updateDomains(ds));
  };
  useEffect(() => {
    if (!shown.length || !chromoBins || zoomedFor.current === patient) return;
    const first = zoomedFor.current === null;
    zoomedFor.current = patient;
    if (first && linkedLocation() && linkAppliesTo(readDeepLink(), patient)) return;
    zoomToShown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.length, chromoBins, patient]);

  const selector = (
    <Space wrap>
      <WalkSetSelector value={walkset} onChange={setWalkset} peelStatus={peelRaw.status} regenSets={regenSets} />
      {isRegenSet(walkset) && regenRaw.status === "ok" && (
        <Text type="secondary">{(regenRaw.data?.walks || []).length} walks in {regenSetLabel(walkset)} (walks_{walkset}.json; regenerated candidates, not curated)</Text>
      )}
      {walkset !== "peel_v4" && peelRaw.status === "ok" && <RecoverySummary data={peelRaw.data} />}
      {walkset === "peel_v4" && peelRaw.status === "ok" && (
        <Text type="secondary">{(peelRaw.data?.walks || []).length} peel walks</Text>
      )}
    </Space>
  );
  const peelBanner = walkset === "peel_v4" && peelRaw.status === "ok" ? <PeelBanner data={peelRaw.data} copies={peelCopies} onCopies={setPeelCopies} hasCplex={(peelRaw.data?.walks || []).some((w) => w.cells_cplex)} /> : null;
  if (walkset === "compare") {
    compareZoom.current = { curated: curatedSource, peel: peelSource };
    return (
      <SingleCellWrapper>
        <ScErrorBoundary resetKey="compare" title="walk set comparison failed">
          <Card size="small" style={{ marginBottom: 8 }}>{selector}</Card>
          <WalkSetCompareCard curatedSource={curatedSource} peelSource={peelSource} cellIds={cellIds} />
          {heatmap}
        </ScErrorBoundary>
      </SingleCellWrapper>
    );
  }
  if (status !== "ok" || !all.length) {
    const reason = isRegenSet(walkset) ? (regenRaw.status === "missing" || regenRaw.status === "error" ? `not available (no walks_${walkset}.json for this report)` : regenRaw.status === "ok" ? "not available (the regenerated set holds no walks)" : `loading ${regenSetLabel(walkset)} walks`) : walkset === "peel_v4" ? (peelRaw.status === "missing" || peelRaw.status === "error" ? "not available (no peel v4 walks for this patient)" : peelRaw.status === "ok" ? "not available (peel v4 file holds no walks)" : "loading peel v4 walks") : t("components.single-cell.ecdna.none");
    return (
      <SingleCellWrapper>
        {walkset !== "curated" || peelRaw.status === "ok" || regenSets.length ? <Card size="small" style={{ marginBottom: 8 }}>{selector}</Card> : null}
        <Empty description={reason} />
      </SingleCellWrapper>
    );
  }
  const labelWidth = insets?.left > 120 ? insets.left : 300;
  const rightWidth = insets?.right > 0 ? insets.right : 60;
  // default single-walk card: the shown walk with the most carrier cells, not a one-cell variant
  const focused = (activeFocus && (filtered.find((w) => w.id === activeFocus) || byId.get(activeFocus))) || defaultFocusWalk(shown, cellIds);
  return (
    <SingleCellWrapper>
      <ScEventModal />
      <ScErrorBoundary resetKey={`${selected.join("|")}-${activeFocus}`} title="ecDNA view failed">
        <Row gutter={SC_GUTTER}>
          <Col span={24}>
            <Card size="small" title={<Space><BranchesOutlined />{t("components.single-cell.ecdna.title", { count: all.length })}<Provenance id="walks" /></Space>} extra={<HelpDrawer />}>
              <div style={{ marginBottom: 8 }}>{selector}{peelBanner}</div>
              {idMatch.listed > 0 && idMatch.matched === 0 && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 10 }}
                  message={t("components.single-cell.ecdna.id-mismatch", { count: idMatch.listed, example: idMatch.example, cell: cellIds[0] })}
                />
              )}
              <WalkPicker families={families} total={all.length} nCells={cellIds.length} filters={filters} setFilters={setFilters} colorOf={colorOf} selected={selected} onSelect={setSelected} onShowTable={() => setShowTable((v) => !v)} tableOpen={showTable} focus={activeFocus} onHover={setChipHover} recovery={walkset === "curated" ? recovery : null} />
              {showTable && (
                <div style={{ marginTop: 10 }}>
                  <WalkTable walks={filtered} total={all.length} filters={filters} setFilters={setFilters} colorOf={colorOf} selected={selected} onSelect={setSelected} focus={activeFocus} onFocus={(id) => { setSelected((prev) => (prev.includes(id) ? prev : [...prev, id])); setFocus(id); }} nCells={cellIds.length} recovery={walkset === "curated" ? recovery : null} />
                </div>
              )}
            </Card>
          </Col>
          <Col span={24}>
            {/* Genome View navigation: brush one or more regions on the chromosome strip (side-by-side
                panels), type chr:start-end|chr:start-end, or locate genes; the walks and heatmap follow */}
            <TracksLegendPanel
              {...{
                loading: genes.loading,
                genesList,
                error: genes.error,
                chromoBins,
                visible: true,
                handleYscaleModeChange: setYScaleMode,
                cellYscaleOption: true,
                yScaleMode,
                plotInsets: { left: labelWidth, right: rightWidth },
                plotHeight: NAV_H,
              }}
            />
          </Col>
          <Col span={24}>
            <Card
              size="small"
              title={<Space size={6}><NodeExpandOutlined />{t("components.single-cell.ecdna.plot-title", { count: shown.length })}<HintLine inline provenance="walks" text={t("components.single-cell.ecdna.plot-help")} /></Space>}
              extra={
                <Space wrap>
                  <DisplayMenu
                    rows={[
                      { label: t("components.single-cell.ecdna.display-colour"), control: <Segmented size="small" value={colorBy} onChange={setColorBy} options={[{ value: "walk", label: t("components.single-cell.ecdna.color-walk") }, { value: "chromosome", label: t("components.single-cell.ecdna.color-chr") }]} /> },
                      { label: t("components.single-cell.ecdna.lane"), control: <Slider min={12} max={40} value={laneHeight} onChange={setLaneHeight} style={{ width: 140, margin: "0 6px" }} /> },
                      { label: t("components.single-cell.ecdna.heat-pad"), control: <Select size="small" value={pad} onChange={setPad} style={{ width: 86 }} options={PADS.map((p) => ({ value: p, label: padLabel(p) }))} /> },
                    ]}
                  />
                  <Button size="small" type="primary" ghost onClick={() => zoomToShown()} disabled={!shown.length}>{t("components.single-cell.ecdna.zoom-shown")}</Button>
                  {activeFocus && focused && <Button size="small" onClick={() => zoomToShown([focused])}>{t("components.single-cell.ecdna.zoom-focus", { label: shortLabel(focused.label, 18) })}</Button>}
                  {activeFocus && <Button size="small" type="text" onClick={() => setFocus(null)}>{t("components.single-cell.ecdna.clear-focus")}</Button>}
                </Space>
              }
            >
              <WalksPlot walks={shown} families={shownFamilies} colorOf={colorOf} focus={activeFocus} hover={chipHover} onFocus={(id) => setFocus((f) => (f === id ? null : id))} labelWidth={labelWidth} rightWidth={rightWidth} laneHeight={laneHeight} colorBy={colorBy} nCells={cellIds.length} />
              <div ref={genesRef} style={{ position: "relative", marginLeft: labelWidth, marginRight: rightWidth, height: shown.length ? GENES_H : 0, marginTop: 4, overflow: "hidden" }}>
                {shown.length > 0 && genesList.length > 0 && domains?.length > 0 && genesWidth > 200 && (
                  <>
                    <GenesPlot {...{ width: genesWidth, height: GENES_H, domains, genesList }} />
                    <HoverLine width={genesWidth} height={GENES_H} margins={{ gapX: 50, gapY: 0, gapYUnits: 2 }} />
                  </>
                )}
              </div>
              <WalksLegend />
            </Card>
            {heatmap}
          </Col>
          <Col span={24}>
            {/* reads of the selected cells, opened from the heatmap / event / SNV views (nothing until IGV is opened) */}
            <CellIgvPanel />
          </Col>
          <Col span={24}>
            {/* cells clicked / brushed on the CN heatmap pop up here with their own graph, coverage and allelic tracks */}
            <CellTracksPanel yScaleMode={yScaleMode} />
          </Col>
          <Col span={24}>
            <WalkTreeBars walks={shown} families={shownFamilies} colorOf={colorOf} measured={measured} focus={activeFocus} />
          </Col>
          <Col span={24}>
            <CnStateCard />
          </Col>
          <Col span={24}>
            <WalkDiagram walk={focused} colorOf={colorOf} cellIds={cellIds} />
          </Col>
          <Col span={24}>
            <Collapse
              className="sc-walk-relations"
              activeKey={relationsOpen ? ["rel"] : []}
              onChange={(keys) => dispatch(singleCellActions.updateLayout({ walkRelationsOpen: keys.length > 0 }))}
              items={[
                {
                  key: "rel",
                  label: <Space size={6}><ClusterOutlined />{t("components.single-cell.ecdna.relations-title")}<Text type="secondary">{t("components.single-cell.ecdna.relations-sub", { count: shown.length })}</Text></Space>,
                  children: relationsOpen && (
                    <Row gutter={SC_GUTTER}>
                      <Col span={24}>
                        <WalkContainmentCard walks={shown} colorOf={colorOf} cellIds={cellIds} focus={activeFocus} onFocus={(id) => setFocus((f) => (f === id ? null : id))} />
                      </Col>
                      <Col span={24}>
                        <WalkCooccurrence walks={shown} families={shownFamilies} cellIds={cellIds} colorOf={colorOf} minCn={filters.minCn} />
                      </Col>
                    </Row>
                  ),
                },
              ]}
            />
          </Col>
        </Row>
      </ScErrorBoundary>
    </SingleCellWrapper>
  );
}
