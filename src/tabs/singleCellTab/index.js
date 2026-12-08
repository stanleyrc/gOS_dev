import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Affix, Alert, Col, Empty, Progress, Row, Space, Switch, Typography } from "antd";
import CellHeatmapPanel from "../../components/singleCell/cellHeatmapPanel";
import SavedViewChip from "../../components/singleCell/savedViewChip";
import HelpDrawer from "../../components/singleCell/helpDrawer";
import CellIgvPanel from "../../components/singleCell/cellIgvPanel";
import UmapPanel from "../../components/singleCell/umapPanel";
import SpatialPanel from "../../components/singleCell/spatial/spatialPanel";
import SpatialBeside, { SpatialToolbar } from "../../components/singleCell/spatial/spatialBeside";
import useSpatial from "../../components/singleCell/spatial/useSpatial";
import { SpatialLayoutProvider, SpatialSection, useSpatialLayoutState } from "../../components/singleCell/spatial/spatialLayoutContext";
import CladeComparisonCard from "../../components/singleCell/cladeComparisonCard";
import HicScPanel from "../../components/singleCell/hic/hicScPanel";
import PpfitLink from "../../components/singleCell/ppfit/ppfitLink";
import ConvergencePanel from "../../components/singleCell/convergencePanel";
import CellQuickSelect from "../../components/singleCell/cellQuickSelect";
import CellSelectionPanel from "../../components/singleCell/cellSelectionPanel";
import CellTracksPanel from "../../components/singleCell/cellTracksPanel";
import GroupGraphsPanel, { GroupViewBar, useGroupGraphState } from "../../components/singleCell/groupGraphsPanel";
import PhyloBarsCard from "../../components/singleCell/phyloBarsCard";
import PendingEventOpener from "../../components/singleCell/pendingEventOpener";
import TracksLegendPanel from "../../components/tracksLegendPanel";
import singleCellActions from "../../redux/singleCell/actions";
import HeightHandle from "../../components/singleCell/heightHandle";
import SingleCellWrapper from "../../components/singleCell/index.style";
import ScEventModal from "../../components/singleCell/scEventModal";
import Wrapper from "./index.style";
import { SC_GUTTER } from "../../components/singleCell/density";
import { readViewLink } from "../../helpers/singleCell/deepLink";
import { readsProtoFlags } from "../../helpers/singleCell/reads/devFlag";

const { Text } = Typography;

/**
 * Height of what stays pinned above the navigation: the case header plus the
 * sticky tab bar (both vary by case and while scrolling).
 */
function usePinnedHeaderHeight(fallback = 144) {
  const [height, setHeight] = useState(fallback);
  useEffect(() => {
    const header = document.querySelector(".ant-home-header-container");
    const tabs = document.querySelector(".ant-home-content-container > .ant-tabs > .ant-tabs-nav");
    if (!header) return undefined;
    const measure = () =>
      setHeight(
        Math.round(header.getBoundingClientRect().height + (tabs ? tabs.getBoundingClientRect().height : 0)) || fallback
      );
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    if (tabs) observer.observe(tabs);
    return () => observer.disconnect();
  }, [fallback]);
  return height;
}

/** Patient-level single-cell view: phylogeny, heatmaps, reads, and per-cell tracks. */
export default function SingleCellTab() {
  const { t } = useTranslation("common");
  const dispatch = useDispatch();
  const { loading, loadingPercentage, error, missing, cells, layout, plotInsets, rna } = useSelector(
    (state) => state.SingleCell
  );
  const dataset = useSelector((state) => state.Settings.dataset);
  const patient = useSelector((state) => state.SingleCell.patient);
  const spatialData = useSpatial(dataset, patient?.caseReportId);
  const spatialLayout = useSpatialLayoutState(spatialData.status === "ok" && Boolean(spatialData.data?.points?.length));
  const chromoBins = useSelector((state) => state.Settings.chromoBins);
  const genes = useSelector((state) => state.Genes);
  // brief 74: reports with cell groups switch between the heatmap, the groups' pseudobulk graphs, or both (?view=, ?group=)
  const groupView = useGroupGraphState();
  const showHeatmap = !groupView.active || groupView.view !== "graphs";
  const [yScaleMode, setYScaleMode] = useState(() => readViewLink().yScale || "cell"); // ?yscale=common|individual
  const [pinned, setPinned] = useState(false);
  const [dragNav, setDragNav] = useState(null);
  const headerHeight = usePinnedHeaderHeight();
  // Height of the navigation as currently drawn (compact while pinned): the
  // heatmap toolbar sticks just below it.
  const navRef = useRef(null);
  const [navHeight, setNavHeight] = useState(0);
  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setNavHeight(Math.round(el.getBoundingClientRect().height)));
    observer.observe(el);
    return () => observer.disconnect();
  });
  // dev flag (readsproto=1&readsat=chr:pos&readscells=..): open the cell reads panel once the patient is loaded
  const protoOpened = useRef(false);
  useEffect(() => {
    const f = readsProtoFlags();
    if (protoOpened.current || !f.on || !f.at || !cells.length) return;
    protoOpened.current = true;
    dispatch(singleCellActions.openIgv({ cellIds: f.cells, chromosome: f.at.chromosome, position: f.at.position, label: "prototype" }));
  }, [cells.length, dispatch]);

  if (loading) {
    return (
      <Wrapper>
        <Space direction="vertical" align="center" className="sc-tab-loading">
          <Progress type="circle" percent={loadingPercentage} size={72} />
          <Text type="secondary">{t("components.single-cell.loading")}</Text>
        </Space>
      </Wrapper>
    );
  }
  if (error) {
    return (
      <Wrapper>
        <Alert
          type="error"
          showIcon
          message={t("components.single-cell.errors.load")}
          description={error.message}
        />
      </Wrapper>
    );
  }
  if (missing) return null;
  if (!cells.length) {
    return (
      <Wrapper>
        <Empty description={t("components.single-cell.no-cells")} />
      </Wrapper>
    );
  }

  const toggle = (key) => (checked) => dispatch(singleCellActions.updateLayout({ [key]: checked }));

  return (
    <SpatialLayoutProvider value={spatialLayout}>
    <Wrapper style={{ "--sc-sticky-top": `${headerHeight + (pinned ? navHeight : 0)}px` }}>
      <PendingEventOpener />
      <ScEventModal />
      <Row gutter={SC_GUTTER}>
        <Col span={24}>
          <CellQuickSelect />
        </Col>
        <Col span={24}>
          <Space wrap size={[16, 4]} className="sc-tab-toggles">
            <HelpDrawer compact />
            {rna.status === "ok" && (
              <Space size={6}>
                <Switch size="small" checked={layout.showUmap} onChange={toggle("showUmap")} />
                <Text>{t("components.single-cell.toggles.umap")}</Text>
              </Space>
            )}
            <Space size={6}>
              <Switch size="small" checked={layout.showCellTable} onChange={toggle("showCellTable")} />
              <Text>{t("components.single-cell.toggles.cell-table")}</Text>
            </Space>
            <Space size={6}>
              <Switch size="small" checked={Boolean(layout.compactHeader)} onChange={toggle("compactHeader")} />
              <Text title="Collapse the patient header and the karyotype / gene track into a thin bar">Compact header</Text>
            </Space>
            <Space size={6}>
              <Switch size="small" checked={Boolean(layout.keepGeneTrack)} onChange={toggle("keepGeneTrack")} />
              <Text>{t("components.single-cell.toggles.keep-genes")}</Text>
            </Space>
            <Space size={6}>
              <Switch size="small" checked={Boolean(layout.keepToolbar)} onChange={toggle("keepToolbar")} />
              <Text title="Keep the phylogeny and heatmap controls header visible while scrolling (off: it scrolls away so it never covers the heatmap)">Keep heatmap controls visible</Text>
            </Space>
            <Space size={6}>
              <Switch size="small" checked={Boolean(layout.showTreeBars)} onChange={toggle("showTreeBars")} />
              <Text>{t("components.single-cell.toggles.tree-bars")}</Text>
            </Space>
            <SpatialToolbar />
            <SavedViewChip />
          </Space>
        </Col>
        <SpatialSection k="nav" col strip={false}>
          {/* Same navigation as the Genome View (chromosome brush strip for one or
              more side-by-side regions, location box, gene search), padded so
              its genome plots line up with the heatmap's genomic columns. While
              pinned during scrolling it shrinks to the plots alone. */}
          <div className="sc-nav-affix">
          <Affix offsetTop={headerHeight} onChange={(affixed) => setPinned(Boolean(affixed))}>
            <div ref={navRef}>
            <TracksLegendPanel
              {...{
                loading: genes.loading,
                genesList: genes.list,
                error: genes.error,
                chromoBins,
                visible: true,
                handleYscaleModeChange: setYScaleMode,
                cellYscaleOption: true,
                yScaleMode,
                compact: pinned || Boolean(layout.compactHeader),
                plotInsets,
                plotHeight: dragNav ?? layout.navHeight,
                compactKeepsGenes: Boolean(layout.keepGeneTrack),
                tight: true,
              }}
            />
            </div>
          </Affix>
          </div>
          <SingleCellWrapper>
            <HeightHandle
              title={t("components.single-cell.heatmap.resize-genes")}
              onResize={(dy) => setDragNav(Math.max(140, Math.min(800, layout.navHeight + dy)))}
              onCommit={(dy) => {
                dispatch(singleCellActions.updateLayout({ navHeight: Math.max(140, Math.min(800, layout.navHeight + dy)) }));
                setDragNav(null);
              }}
              onReset={() => dispatch(singleCellActions.updateLayout({ navHeight: 240 }))}
            />
          </SingleCellWrapper>
        </SpatialSection>
        {/* public droplet Hi-C reports only (cells with has_hic): contact maps of the selected cluster; renders nothing otherwise; above the graphs (user, brief ho) */}
        <Col span={24}>
          <HicScPanel />
        </Col>
        {/* brief 95: the card's toggle row on every single-cell report (view, grouping, QC-fail hide, group chips) */}
        {patient && (cells || []).length > 0 && (
          <Col span={24}>
            <GroupViewBar state={groupView} />
          </Col>
        )}
        {showHeatmap && (
        <Col span={24}>
          {spatialLayout.active && spatialLayout.mode === "beside" ? (
            <SpatialBeside heatmap={<CellHeatmapPanel />} map={<SpatialPanel bare />} />
          ) : (
            <CellHeatmapPanel />
          )}
        </Col>
        )}
        {groupView.active && groupView.view !== "cells" && (
          <Col span={24}>
            <GroupGraphsPanel state={groupView} />
          </Col>
        )}
        <Col span={24}>
          <CladeComparisonCard />
        </Col>
        <Col span={24}>
          <PpfitLink />
        </Col>
        <Col span={24}>
          <ConvergencePanel />
        </Col>
        <SpatialSection k="igv" col>
          <CellIgvPanel />
        </SpatialSection>
        {layout.showUmap && rna.status === "ok" && (
          <SpatialSection k="umap" col>
            <UmapPanel />
          </SpatialSection>
        )}
        {/* Slide-tag patients: tissue positions (data/<patient>/spatial.json); renders nothing otherwise.
            Beside the heatmap (above) or, in the "below" layout, a card of its own. */}
        {!(spatialLayout.active && spatialLayout.mode === "beside") && <SpatialPanel />}
        {layout.showCellTable && (
          <Col span={24}>
            <CellSelectionPanel />
          </Col>
        )}
        {layout.showTreeBars && (
          <SpatialSection k="treebars" col>
            <PhyloBarsCard defaultTracks={["snv_count"]} />
          </SpatialSection>
        )}
        <SpatialSection k="tracks" col>
          <CellTracksPanel yScaleMode={yScaleMode} />
        </SpatialSection>
      </Row>
    </Wrapper>
    </SpatialLayoutProvider>
  );
}
