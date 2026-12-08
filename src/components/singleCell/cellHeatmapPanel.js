import { ampliconOptions, optionDomains } from "../../helpers/singleCell/ampliconPicker";
import { fitHeatmapHeight } from "../../helpers/singleCell/heatmapFit";
import { findEntryByKey } from "../../helpers/singleCell/complexFamilies";
import { splitMissingGenomes } from "../../helpers/singleCell/missingGenomes";
import { treeNoteDisplay, treeQualityNote } from "../../helpers/singleCell/compareChoices";
import { drawnTreeEntry, hasOtherTopologies, sameTopologyAsBase, treeVariants, variantShortLabel } from "../../helpers/singleCell/treeVariants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Alert, Button, Card, Checkbox, Popover, Segmented, Select, Space, Tag, Tooltip, Typography } from "antd";
import { ApartmentOutlined, ColumnWidthOutlined, CloseOutlined, ExpandOutlined, FullscreenExitOutlined, FullscreenOutlined, InfoCircleOutlined, SettingOutlined } from "@ant-design/icons";
import { AiOutlineDownload, AiOutlineZoomIn, AiOutlineZoomOut } from "react-icons/ai";
import { FOCUS_STORAGE_KEY, focusHeatmapHeight, initialFocus, isFocusToggleKey, searchWithFocus } from "../../helpers/singleCell/focusMode";
import HeatmapCanvas from "./heatmapCanvas";
import { CF_FIELDS, CF_FIELD_NAMES, cfSettings, cfStripFields, cfKeyOfField, lowSupportIds, groupMembers, stripLegend, subtreeGroups, cladeAtNode, cladeOverlay, cladeTooltip, drawnMembers, icicleModel, visibleClades, withCladeFinalFields } from "../../helpers/singleCell/cladesFinal";
import CladeIcicleCanvas, { ICICLE_COL, ICICLE_GAP, LINEAGE_COL, icicleWidth } from "./cladeIcicleCanvas";
import CladeFinalControls from "./cladeFinalControls";
import useCfFieldColors from "./useCfFieldColors";
import StripLabels from "./stripLabels";
import HintLine, { Provenance } from "./hintLine";
import { isCohortCard } from "../../helpers/singleCell/cohortCard";
import PhylogenyCanvas from "./phylogenyCanvas";
import BranchDiffDrawer from "./branch/branchDiffDrawer";
import GeneInfoDrawer from "./rna/geneInfoDrawer";
import SnvSiteDrawer from "./snvSiteDrawer";
import SavedGroupsBar from "./savedGroupsBar";
import { branchVariants, hasAnchors } from "../../helpers/singleCell/branchSnvs";
import { carrierRows } from "../../helpers/singleCell/snvIsolate";
import SnvSelectionBar from "./snvSelectionBar";
import { idsToColumns, knownIds, parseSnsel, serializeSnsel, SNSEL_PARAM } from "../../helpers/singleCell/snvSelection";
import SnvIsolatePanel from "./snvIsolatePanel";
import { cladeNodeLabels, namedGroupLabels } from "../../helpers/singleCell/clades";
import usePatientClades from "./usePatientClades";
import { useEcdnaStatus } from "./ecdnaStatusChip";
import { withCladeEcdnaFields, defaultCladeEcdnaFields } from "../../helpers/singleCell/cellCladeEcdnaFields";
import usePatientTmb from "./usePatientTmb";
import { TMB_TRACK, cellTmbMap, fmtTmb, tmbAxisMax, tmbBarColor, tmbBarFraction, tmbTooltipLines } from "../../helpers/singleCell/tmb";
import { themePalette } from "../../helpers/singleCell/themes";
import { layoutTree } from "../../helpers/singleCell/newick";
import HeatmapLegend from "./heatmapLegend";
import RowLabelsCanvas from "./rowLabelsCanvas";
import { pickerConfig, typeOfCell } from "../../helpers/singleCell/trackBrowser/graphPicker";
import { focusCellOf, isSummaryId } from "../../helpers/singleCell/groupGraphs";
import { previewTransform, subsetRows } from "../../helpers/singleCell/summaryStrip";
import { rowBands, rowLabel } from "../../helpers/singleCell/trackBrowser/heatmapView";
import MutationSidePanel, { SNV_CATEGORIES } from "./mutationSidePanel";
import { snvCategoryLabel } from "../../helpers/singleCell/snvCategoryLabels";
import { filterSnvColumns, hasCladeScores } from "../../helpers/singleCell/snvSites";
import { ampliconRegions, labelRegions } from "../../helpers/singleCell/ampliconRegions";
import { useGeneModels } from "../genes/useGeneModels";
import { effectiveSnvMetric } from "../../helpers/singleCell/snvBinning";
import { appendSnv } from "../../helpers/singleCell/snvColumnar";
import { CN_MAPPED_PARAM, cnMappedSummary } from "../../helpers/singleCell/cnMapped";
import { SnvTrackControls, useSnvAnnot, useSnvTracks, useTreeSiteFit } from "./snvAnnotTracks";
import { snvCopyNumber } from "../../helpers/singleCell/snvCopyNumber";
import PaletteEditor from "./paletteEditor";
import HeightHandle from "./heightHandle";
import ExpressionSidePanel, { GENE_COLUMN_WIDTH } from "./expressionSidePanel";
import PinnedGenesOverlay from "./pinnedGenesOverlay";
import PinGenesControl from "./pinGenesControl";
import useContainerWidth from "./useContainerWidth";
import usePixelRatio from "./usePixelRatio";
import singleCellActions from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import scaActions from "../../redux/scAnalysis/actions";
import useTreeView from "./useTreeView";
import { useQcCells } from "./useCovQc";
import { withQcColumn } from "../../helpers/singleCell/cellQc";
import {
  MISSING_RGBA,
  binLabel,
  chromosomeSpans,
  cnColorer,
  discreteColumnLookup,
  discreteGroups,
  domainExtents,
  expressionRGBA,
  genomicColumnLookup,
  genomicColumnLookupMax,
  genomicTicks,
  hexToRgb,
  junctionRGBA,
  packRGBA,
  panDomain,
  rowMap,
  snvColumnOrder,
  snvMetricMax,
  vafRGBA,
  treeColumnOrder,
  wheelZoomFactor,
  zoomDomain,
  annotationColors,
  hmNormOf,
  isDarkPlots,
  ploidyLog2,
  ploidyNormColorer,
  rowPloidy,
} from "../../helpers/singleCell/matrix";
import Wrapper from "./index.style";
import usePlotTheme from "./usePlotTheme";
import { currentPlotTheme } from "../../helpers/singleCell/plotTheme";
import { fieldLabel } from "../../helpers/singleCell/fieldLabels";
import { PLOIDY_TRACK, barPixels, modalPloidy, ploidyAxisMax, ploidyBarFraction, ploidyDeviation, ploidyDeviationColor, ploidyTooltipLines } from "../../helpers/singleCell/ploidyBars";
import useDriverLayer from "./drivers/useDriverLayer";
import DriverControls from "./drivers/driverControls";
import DriverColumnHeader from "./drivers/driverColumnHeader";
import JunctionColumnHeader from "./junctionColumnHeader";
import {
  JUNCTION_FOCUS_PARAMS,
  carrierRows as junctionCarrierRows,
  effectiveFilter,
  isZoomed,
  junctionBreakends,
  junctionColumns,
  junctionFocusToSearch,
  junctionLabel,
  junctionStats,
  junctionType,
  walkOptions,
} from "../../helpers/singleCell/junctionFocus";
import DriverWidthControl from "./drivers/driverWidthControl";
import { DRIVER_AUTO_COL, DRIVER_AUTO_COL_BESIDE, DRIVER_LAYOUT_PARAMS, driverLayoutToSearch, driverView, panRange, zoomRange } from "../../helpers/singleCell/driverColumns";
import DriverLayerDrawer from "./drivers/driverLayerDrawer";
import { DEFAULT_SNV_TRACKS } from "../../helpers/singleCell/snvAnnot";
import { SPLIT_PARAMS, dragSplitter, fractionsToLayout, layoutFractions, splitToSearch, splitWidths } from "../../helpers/singleCell/panelSplit";
import { driverColors } from "./drivers/driverColors";
import { SELECTION_PARAMS, branchMarkText, driverBranchMarks, entryStates, classLabel, rescueText, serializeSelection, snvStateLabel, snvVafCell } from "../../helpers/singleCell/driverLayer";
import useCellLabels from "./useCellLabels";
import SelectionExport from "./selectionExport";
import useCellSignatures from "./useCellSignatures";
import { ANNOTATION_PARAMS, ANNOTATION_WIDTHS, SIGNATURE_FIELD, annotationToSearch, annotationWidth as normaliseAnnotationWidth, cellSignatureFit, dominantSignature, signatureSegments, signatureTooltip } from "../../helpers/singleCell/cellSignatures";
import { signatureColor } from "../../helpers/singleCell/signatureColors";
import { useTooltipGuard } from "./useTooltipGuard";
import { displayLabel, walkName, walkTip } from "../../helpers/singleCell/egfrLabels";
import { mixedNormalization } from "../../helpers/coverageNormalization";

const CN_MAPPED_IDLE = { status: "idle", data: null, error: null };

const { Text } = Typography;
const NOT_ANNOTATIONS = new Set(["pair", "well", "entry_type", "patient_id", "clone_id", "cell_id", "tumor_type", "disease", "primary_site", "summary", "caseReportId", "normalization_note", "normalization_short"]);
const GAP = 4;
const SUMMARY_ROW_H = 12; // brief 74: one pseudobulk summary row per cell group in the strip above the heatmap
const TRACK_LABEL_ROOM = 92; // px kept free right of the beside-SNV annotation strips for their track names
// Genome plots (navigation genes/cytobands, cell tracks) keep 50 px margins
// and 50 px between regions; the heatmap uses the same so they line up.
const GENOME_MARGIN = 50;
const DOMAIN_GAP = 50;
// The cell tracks sit inside nested cards (cellTracksPanel TRACK_NESTING), so
// the genomic area keeps at least this much room on each side for them to match.
const MIN_GENOME_LEFT = GENOME_MARGIN + 40;
const MIN_GENOME_RIGHT = GENOME_MARGIN + 24;
// Tree block = tree + gap + 2 px handle + gap (the row is a flex box with 4 px gaps).
const HANDLE_WIDTH = 10;
const TREE_MIN = 80;
const TREE_MAX = 900;
const CF_LEVEL_COLORS = ["#1f5fa8", "#d4661a", "#2e8b3d", "#8e44ad", "#c0392b", "#0f8a8a", "#8c6d1f", "#d6338a"]; // final-clade boxes by level
const STRIP_HANDLE = 6; // drag handle between the annotation strips and the heatmap (the row adds a GAP on each side)
const AXIS_HEIGHT = 18;
const TICK_HEIGHT = 16;
const SELECTED_RGBA = packRGBA(hexToRgb("#262626"));
// ploidy-normalized heatmap: mark of rows drawn in raw CN (no ploidy), in the first annotation strip
const RAW_CN_MARK = "#D01C8B";
const RAW_CN_MARK_RGBA = packRGBA(hexToRgb(RAW_CN_MARK));

// "Fit" (brief ho): short rows, so the whole tree, heat map and strips fit one screen (viewport minus the toolbar and
// axis room), e.g. MGH285 (461 cells) on 1440 x 900 and on a 1920 x 1080 projector; fixed heights stay selectable
// datasets without scDefaults.fitRows keep the earlier "auto" height (6 px rows, 160-720 px)
const heatmapHeight = (nRows, rowHeight = "auto", viewportH = 900, fit = false) =>
  fit || rowHeight !== "auto" ? fitHeatmapHeight(nRows, rowHeight, viewportH) : Math.min(720, Math.max(160, nRows * 6));
const ROW_HEIGHTS = ["auto", 1, 2, 3, 4, 6, 10, 14, 20];
const sidePanelWidth = (containerWidth) => Math.round(Math.min(420, Math.max(180, containerWidth * 0.22)));
const isMulti = (event) => event.metaKey || event.ctrlKey;

/**
 * Phylogeny + cells x genome heatmap for a single-cell patient. Rows follow
 * the tree; the heatmap shows copy number (total, major or minor allele),
 * SNVs or junction copy number. Beside the copy number, a compact mutation
 * matrix uses the same rows. Hovering a row highlights the cell in every
 * linked view (tree, UMAP).
 *
 * Click a leaf or row to pull up that cell; Cmd/Ctrl-click adds or removes
 * cells; Shift-click selects a range; click an internal node for its clade.
 */
export default function CellHeatmapPanel() {
  const pt = usePlotTheme();
  // annotation strips: "not selected" / "no value" cells take the panel tint, not white
  const stripBlank = useMemo(() => packRGBA(hexToRgb(pt.panelAlt)), [pt]);
  const { t } = useTranslation("common");
  const cellLabels = useCellLabels();
  const dispatch = useDispatch();
  const sc = useSelector((state) => state.SingleCell);
  const scDefaults = useSelector((state) => state.Settings.dataset?.scDefaults) || null; // per-dataset opt-in features
  // a cohort card (scDefaults.cohortCardReports): its tree.nwk only groups samples by patient (no cohort root, no scale)
  const cohortCard = useSelector((state) => isCohortCard(state.Settings.dataset, state.SingleCell.patient?.caseReportId));
  // graph-picker reports (metadata graph_picker): rows are genome graphs of several types (bulk, clone WGS, pseudobulk,
  // cells) in type order, with a type strip, row names (label · ploidy) and type separators
  const caseMeta = useSelector((state) => state.CaseReport?.metadata);
  const picker = useMemo(
    () => (caseMeta && sc.patient && `${caseMeta.caseReportId}` === `${sc.patient.caseReportId}` ? pickerConfig(caseMeta) : null),
    [caseMeta, sc.patient]
  );
  const { domains, chromoBins, defaultDomain, genomeLength, zoomedByCmd } = useSelector((state) => state.Settings);
  const expression = useSelector((state) => state.ScAnalysis.expression);
  const geneList = useSelector((state) => state.ScAnalysis.geneList);
  const showExpression = expression.status === "ok" && Boolean(expression.values);
  const [containerRef, containerWidth] = useContainerWidth();
  const pixelRatio = usePixelRatio();
  const [hover, setHover] = useState(null);
  const hoverTipRef = useTooltipGuard(hover, () => setHover(null));
  /* ---- focus mode: the card fills the viewport (button, `f` to toggle, Esc to leave, ?focus=1) ---- */
  const [focus, setFocusState] = useState(() => {
    let stored = null;
    try { stored = window.sessionStorage.getItem(FOCUS_STORAGE_KEY); } catch (e) { /* no storage */ }
    return initialFocus(window.location.search, stored);
  });
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const [focusHeight, setFocusHeight] = useState(null);
  const focusBody = useRef(null);
  const focusInner = useRef(null);
  const setFocus = useCallback((on) => {
    setFocusState(on);
    try { window.sessionStorage.setItem(FOCUS_STORAGE_KEY, on ? "1" : "0"); } catch (e) { /* no storage */ }
    try {
      const next = searchWithFocus(window.location.search, on);
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${next}${window.location.hash}`);
    } catch (e) { /* no history */ }
    if (!on && typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }, []);
  const [cardGene, setCardGene] = useState(null);   // gene label clicked in the RNA side panel
  const anchorRow = useRef(null);
  const canvasHolder = useRef(null);

  const {
    cells: rawCells,
    cloneColors,
    tree,
    cn,
    allelic,
    snv: snvBase,
    junctions,
    heatmapType,
    snvOrder,
    snvMetric: snvMetricChoice,
    cnMode,
    palette,
    sidePanel,
    hoveredCellId,
    selectedCellIds,
    layout,
  } = sc;
  // CN-mapped sites (copy-number-altered regions placed on the current tree; not tree-building sites): appended to the tree-site
  // matrix when the toggle is on, so the SNV matrix, branch SNVs and site drawers show them; fetched the first time (Web Worker decode)
  const cnMappedOn = Boolean(layout.snvCnMapped);
  const cnMapped = sc.cnMapped || CN_MAPPED_IDLE;
  useEffect(() => {
    if (cnMappedOn && cnMapped.status === "idle" && snvBase.status === "ok") dispatch(singleCellActions.fetchCnMapped());
  }, [cnMappedOn, cnMapped.status, snvBase.status, dispatch]);
  useEffect(() => {
    if (!sc.patient) return;
    try {
      if (new URL(window.location.href).searchParams.get(CN_MAPPED_PARAM) === "1" && !layout.snvCnMapped) dispatch(singleCellActions.updateLayout({ snvCnMapped: true }));
    } catch (error) {
      // no window: toggle only
    }
  }, [sc.patient]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!sc.patient) return;
    try {
      const url = new URL(window.location.href);
      if (cnMappedOn) url.searchParams.set(CN_MAPPED_PARAM, "1");
      else url.searchParams.delete(CN_MAPPED_PARAM);
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
    } catch (error) {
      // no window / history
    }
  }, [cnMappedOn, sc.patient]);
  const snv = useMemo(
    () => (cnMappedOn && cnMapped.status === "ok" && snvBase.status === "ok" ? { ...snvBase, data: appendSnv(snvBase.data, cnMapped.data) } : snvBase),
    [cnMappedOn, cnMapped, snvBase]
  );
  const cnMappedInfo = cnMappedSummary(cnMapped, cnMappedOn);
  const qcCells = useQcCells(rawCells); // + live QC / QC reason annotation fields
  const cladesForTracks = usePatientClades();
  const ecdnaForTracks = useEcdnaStatus();
  // the paper's final clades (clades_final.json): per-cell group / deepest clade / lineage strips, tree overlay, icicle
  const cfDoc = sc.cladesFinal?.status === "ok" ? sc.cladesFinal.data : null;
  const cfFieldColors = useCfFieldColors(); // one color map per clade label, shared with the RNA panels
  const cf = cfSettings(layout, cfDoc); // one label per cell by default; nested clades only when switched on
  const cells = useMemo(
    () => withCladeFinalFields(withCladeEcdnaFields(qcCells, cladesForTracks.status === "ok" ? cladesForTracks.data : null, ecdnaForTracks.status === "ok" ? ecdnaForTracks.data : null), cfDoc),
    [qcCells, cladesForTracks, ecdnaForTracks, cfDoc]
  ); // + Clade (named clades), ecDNA classifier call and final-clade strips
  const cellById = useMemo(() => new Map(cells.map((c) => [c.cell_id, c])), [cells]);
  const cellSignatureSource = useCellSignatures();
  const signatureMode = !layout.cellSignatureMode || layout.cellSignatureMode === "auto"
    ? (cellSignatureSource ? "cell" : "dominant") : layout.cellSignatureMode;
  const showSignature = layout.signatureTrack !== false;
  const signatureLabel = signatureMode === "cell" ? "Signature (per-cell fit)" : "Signature (clone fit)";
  const signatureUnavailable = signatureMode === "cell"
    ? (!cellSignatureSource ? "no per-cell signature fits available for this patient" : null)
    : (sc.signaturesLegacy?.status !== "ok" ? "no clone signature fits available for this patient" : null);
  const signatureFits = useMemo(() => new Map(cells.map((cell) => [cell.cell_id,
    cellSignatureFit(cell, sc.signaturesLegacy?.data, signatureMode === "cell" ? (cellSignatureSource || { cells: [] }) : null)])),
    [cells, sc.signaturesLegacy, signatureMode, cellSignatureSource]);
  const signatureNames = useMemo(() => [...new Set([...signatureFits.values()].flatMap((f) => f?.activities?.map((a) => a.signature) || []))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [signatureFits]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    ANNOTATION_PARAMS.forEach((key) => p.delete(key));
    Object.entries(annotationToSearch(layout)).forEach(([key, value]) => p.set(key, value));
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${p}${window.location.hash}`);
  }, [layout.stripWidth, layout.signatureTrack, layout.cellSignatureMode]); // eslint-disable-line react-hooks/exhaustive-deps
  const cloneNames = useMemo(
    () => [...new Set(cells.map((c) => c.clone_id).filter((c) => c != null))].sort(),
    [cells]
  );

  /* ---- displayed rows: hidden clones removed (tree re-pruned), long branches shortened ---- */
  const { order, treeLayout } = useTreeView();
  const nRows = order.length;
  const hasTree = Boolean(treeLayout);
  const [dragTreeWidth, setDragTreeWidth] = useState(null);
  const treeWidth = hasTree
    ? Math.max(TREE_MIN, Math.min(TREE_MAX, dragTreeWidth ?? layout.treeWidth, containerWidth - 400))
    : 0;
  const cfModel = useMemo(() => (cfDoc && cf.icicle && hasTree ? icicleModel(cfDoc, order, { minStem: cf.minStem }) : null), [cfDoc, cf.icicle, hasTree, order, cf.minStem]);
  const cfIcicleW = cfModel ? icicleWidth(cfModel, cf.lineages) : 0;
  const treeBlock = hasTree ? treeWidth + HANDLE_WIDTH + (cfIcicleW ? cfIcicleW + GAP : 0) : 0;
  const cfTumor = useMemo(() => (cfDoc ? new Set(Object.keys(cfDoc.cells)) : null), [cfDoc]);
  const cfShown = useMemo(() => (cfDoc ? visibleClades(cfDoc, { level: cf.level, minStem: cf.minStem }) : []), [cfDoc, cf.level, cf.minStem]);
  const cfOverlayRects = useMemo(() => (cf.overlay && hasTree ? cladeOverlay(treeLayout, order, cfShown, cfTumor) : []), [cf.overlay, hasTree, treeLayout, order, cfShown, cfTumor]);
  const cfShading = useMemo(
    () => (cfOverlayRects.length ? cfOverlayRects.map((o) => ({ ...o, color: CF_LEVEL_COLORS[(o.clade.level - 1) % CF_LEVEL_COLORS.length], label: o.clade.short || o.id, selected: o.id === cf.picked })) : null),
    [cfOverlayRects, cf.picked]
  );
  const snvReady = snv.status === "ok";
  // GT (PL genotype call) is the default; a matrix without calls falls back to VAF
  const snvMetric = effectiveSnvMetric(snvMetricChoice, snvReady ? snv.data : null);
  const showSide = sidePanel && snvReady && heatmapType !== "snv" && heatmapType !== "drivers";
  const driverLayer = useDriverLayer();
  const driverEntries = driverLayer.columns; // display columns (redundant CN events collapsed); .entry is the representative driver
  // zoom range of the driver columns ([start, end) of driverEntries; null = all) and the block beside the CN heatmap
  const [driverRange, setDriverRange] = useState(null);
  useEffect(() => setDriverRange(null), [driverLayer.shown]);
  const showCnDrivers = heatmapType === "cn" && Boolean(layout.cnDrivers) && driverEntries.length > 0;
  const driverBesideMax = Math.round(Math.max(120, Math.min(420, containerWidth * 0.28)));
  const driverBesideAuto = showCnDrivers
    ? driverView({ n: driverEntries.length, range: driverRange, colPx: layout.driverColPx, maxWidth: driverBesideMax, autoCol: DRIVER_AUTO_COL_BESIDE })
    : null;
  // Side panel widths: dragged (live), saved in the layout, or automatic.
  const [dragGene, setDragGene] = useState(null);
  const maxSide = Math.max(120, containerWidth * 0.6);
  const sideAutoWidth = showSide
    ? Math.round(Math.max(100, Math.min(maxSide, layout.sideWidth ?? sidePanelWidth(containerWidth))))
    : 0;
  const showGenes = Boolean(layout.showGenePanel) && geneList.length > 0 && sc.rna.status === "ok";
  const geneWidth = showGenes
    ? Math.round(
        Math.max(40, Math.min(maxSide, dragGene ?? layout.geneWidth ?? Math.max(60, Math.min(400, GENE_COLUMN_WIDTH * geneList.length))))
      )
    : 0;
  // Drag a panel's left edge: moving left widens it.
  const startWidthDrag = (current, setLive, key) => (event) => {
    event.preventDefault();
    const x0 = event.clientX;
    let latest = current;
    const move = (e) => {
      latest = Math.round(Math.max(40, Math.min(maxSide, current - (e.clientX - x0))));
      setLive(latest);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      dispatch(singleCellActions.updateLayout({ [key]: latest }));
      setLive(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  // Drag the edge of the annotation strips to change their width (all strips together).
  const startStripDrag = (event) => {
    event.preventDefault();
    const x0 = event.clientX;
    const start = normaliseAnnotationWidth(layout.stripWidth);
    const n = Math.max(1, Math.round(annotationWidth / start));
    const move = (e) => {
      const next = Math.round(Math.max(4, Math.min(60, start + (e.clientX - x0) / n)));
      dispatch(singleCellActions.updateLayout({ stripWidth: next }));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  // Annotation strip: selection, clone, and the searched gene's expression when shown.
  // Metadata strips (e.g. GBM state, region) from the cells' manifest records.
  const annotationOptions = useMemo(() => {
    const keys = new Set();
    cells.forEach((c) => Object.keys(c).forEach((k) => keys.add(k)));
    return [...keys].filter((k) => {
      if (NOT_ANNOTATIONS.has(k)) return false;
      if (CF_FIELD_NAMES.has(k)) return true; // final clades: many levels, colored by cladeFieldColors
      const values = new Set(cells.map((c) => c[k]).filter((v) => v != null && v !== "" && typeof v !== "object"));
      return values.size >= 2 && values.size <= 24 && [...values].every((v) => typeof v === "string");
    });
  }, [cells]);
  const metadataFields = withQcColumn(layout.annotationFields, annotationOptions);
  // with final clades the default strips are the clade label + lineage only (the older named-clade / ecDNA strips stay in the field picker)
  if (!layout.annotationFieldsTouched && !cfDoc) defaultCladeEcdnaFields(annotationOptions).forEach((f) => { if (!metadataFields.includes(f)) metadataFields.push(f); });
  if (picker && !layout.annotationFieldsTouched && annotationOptions.includes(picker.typeField) && !metadataFields.includes(picker.typeField)) metadataFields.unshift(picker.typeField);
  const cfFields = cfDoc ? cfStripFields(cfDoc, cf.colorBy).filter((f) => annotationOptions.includes(f)) : [];
  Object.values(CF_FIELDS).forEach((f) => {
    const i = metadataFields.indexOf(f);
    if (i >= 0 && !cfFields.includes(f)) metadataFields.splice(i, 1);
  });
  [...cfFields].reverse().forEach((f) => { if (!metadataFields.includes(f)) metadataFields.unshift(f); });
  const annotationFields = [...metadataFields, ...(showSignature ? [SIGNATURE_FIELD] : [])];
  const signatureColumn = showSignature ? 2 + metadataFields.length : -1;
  const annotationLevels = useMemo(
    () => Object.fromEntries(metadataFields.map((f) => [f, CF_FIELD_NAMES.has(f) ? cfFieldColors(f) : annotationColors(cells.map((c) => c[f]).filter((v) => v != null && v !== ""), themePalette(layout.theme))])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout.theme, cells, annotationFields.join("|"), cfFieldColors]
  );
  const nAnnotation = 2 + annotationFields.length + (showExpression ? 1 : 0);
  const ANNOTATION_COLUMN = normaliseAnnotationWidth(layout.stripWidth);
  // optional ploidy bar column (two strips wide), after the other annotation strips
  const hasPloidy = useMemo(() => cells.some((c) => Number.isFinite(c.ploidy)), [cells]);
  const showPloidy = Boolean(layout.ploidyBars) && hasPloidy;
  const modalPl = useMemo(() => modalPloidy(cells), [cells]);
  const ploidyMax = useMemo(() => ploidyAxisMax(cells, modalPl), [cells, modalPl]);
  // optional TMB bar column (three strips wide) after the ploidy bars: per-cell dropout-corrected mutations per callable Mb
  const patientTmb = usePatientTmb();
  const hasTmb = patientTmb.status === "ok";
  const showTmb = Boolean(layout.tmbBars) && hasTmb;
  const tmbMap = useMemo(() => cellTmbMap(patientTmb.data), [patientTmb]);
  const tmbMax = useMemo(() => tmbAxisMax([...tmbMap.values()]), [tmbMap]);
  const annotationWidth = ANNOTATION_COLUMN * (nAnnotation + (showPloidy ? 3 : 0) + (showTmb ? 3 : 0));
  // Genomic columns start at genomeLeft and leave rightSpace, wide enough for
  // the 50 px-margin genome plots (and the nested cell tracks) to be padded to match.
  // the heatmap canvas starts after the annotation strips, a gap, the strip drag handle and another gap
  // row names (label · ploidy) left of the strips when there is no tree (on by default in graph-picker reports)
  const showRowLabels = !hasTree && (layout.rowLabels ?? Boolean(picker));
  const rowLabelW = Math.round(Math.max(90, Math.min(200, containerWidth * 0.12)));
  const labelBlock = showRowLabels ? rowLabelW + GAP : 0;
  const leftPad = Math.max(0, MIN_GENOME_LEFT - (treeBlock + labelBlock + annotationWidth + STRIP_HANDLE + 2 * GAP));
  const genomeLeft = leftPad + treeBlock + labelBlock + annotationWidth + STRIP_HANDLE + 2 * GAP;
  // Panels right of the strips: CN heatmap | drivers | SNVs beside. Widths are the automatic ones, or the split the
  // user dragged (fractions layout.cnw / drvbw / snbw, URL cnw / drvbw / snbw; live while a splitter moves).
  const [dragSplit, setDragSplit] = useState(null);
  const panelsPresent = ["cn", ...(driverBesideAuto ? ["drv"] : []), ...(showSide ? ["snv"] : [])];
  const storedSplit = dragSplit || layoutFractions(layout);
  const panelSplit =
    panelsPresent.length > 1
      ? splitWidths({
          // room right of the SNV strips for their track names
          total: containerWidth - genomeLeft - (showGenes ? geneWidth + GAP : 0) - (panelsPresent.length - 1) * GAP - (showSide && (layout.snvTracks || DEFAULT_SNV_TRACKS).length > 0 && !showGenes ? TRACK_LABEL_ROOM : 0),
          present: panelsPresent,
          fractions: storedSplit,
          auto: { drv: driverBesideAuto?.width, snv: sideAutoWidth },
        })
      : null;
  const splitStored = Boolean(panelSplit && panelsPresent.every((k) => storedSplit?.[k]));
  const sideWidth = panelSplit?.snv ?? sideAutoWidth;
  const driverBeside = driverBesideAuto
    ? driverView({
        n: driverEntries.length,
        range: driverRange,
        colPx: splitStored ? null : layout.driverColPx,
        maxWidth: panelSplit.drv,
        autoCol: splitStored ? panelSplit.drv / Math.max(1, driverEntries.length) : DRIVER_AUTO_COL_BESIDE,
      })
    : null;
  const rightSpace = Math.max(
    MIN_GENOME_RIGHT,
    (showSide ? sideWidth + GAP : 0) + (showGenes ? geneWidth + GAP : 0) + (driverBeside ? driverBeside.width + GAP : 0)
  );
  const heatWidth = panelSplit ? Math.max(40, panelSplit.cn) : Math.max(200, containerWidth - genomeLeft - rightSpace);
  // splitter between panel `left` and the next one: drag moves px between the two; double-click resets the split
  const startSplitDrag = (left) => (event) => {
    event.preventDefault();
    if (!panelSplit) return;
    const x0 = event.clientX;
    const w0 = { ...panelSplit };
    let latest = null;
    const move = (e) => {
      latest = dragSplitter({ widths: w0, present: panelsPresent, left, dx: e.clientX - x0 });
      setDragSplit(latest);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (latest) dispatch(singleCellActions.updateLayout(fractionsToLayout(latest)));
      setDragSplit(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const resetSplit = () => dispatch(singleCellActions.updateLayout({ ...fractionsToLayout(null), driverColPx: null, sideWidth: null }));
  const splitTitle = "Drag to resize the panels (copy number | drivers | SNVs); double-click to reset";
  // visible driver columns and their block width (standalone: the heatmap width; beside CN: its own block)
  const driverViewNow = heatmapType === "drivers" ? driverView({ n: driverEntries.length, range: driverRange, colPx: layout.driverColPx, maxWidth: heatWidth, autoCol: DRIVER_AUTO_COL }) : driverBeside;
  const driverVisible = useMemo(
    () => (driverViewNow ? driverEntries.slice(driverViewNow.start, driverViewNow.end) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [driverEntries, driverViewNow?.start, driverViewNow?.end]
  );
  const [dragHeight, setDragHeight] = useState(null);
  const fitToViewport = focus && layout.rowHeight === "auto" && focusHeight != null;
  const [viewportH, setViewportH] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 900));
  useEffect(() => {
    const on = () => setViewportH(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const fitHeight = fitToViewport ? focusHeight : heatmapHeight(nRows, layout.rowHeight, viewportH, scDefaults?.fitRows === true);
  // graph-picker reports: a few graphs get readable rows (up to 18 px each, at most 720 px) under "Fit"
  const baseHeight = layout.heatmapHeight || (picker && layout.rowHeight === "auto" && !fitToViewport ? Math.max(fitHeight, Math.min(720, nRows * 18)) : fitHeight);
  const height = dragHeight ?? baseHeight;
  const clampHeight = (h) => Math.round(Math.max(120, Math.min(6000, h)));
  const heightNow = useRef(height);
  heightNow.current = height;
  // keys: `f` toggles focus (only for the card on screen), Esc leaves it unless a drawer / modal / dropdown is open
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (!focus || event.defaultPrevented) return;
        if (document.querySelector(".ant-drawer-open, .ant-modal-wrap:not([style*='display: none']), .ant-select-open, .ant-popover:not(.ant-popover-hidden), .ant-dropdown:not(.ant-dropdown-hidden)")) return;
        setFocus(false);
        return;
      }
      if (!isFocusToggleKey(event)) return;
      const el = containerRef.current;
      if (!focus && !(el && el.getClientRects().length > 0)) return; // card not on screen (another tab)
      event.preventDefault();
      setFocus(!focus);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus, setFocus, containerRef]);
  useEffect(() => {
    const onChange = () => setBrowserFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleBrowserFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  };
  // "Fit" row height in focus mode: the rows take what the viewport leaves after the header, axis and legend
  useEffect(() => {
    if (!focus) {
      setFocusHeight(null);
      return undefined;
    }
    const body = focusBody.current;
    const inner = focusInner.current;
    if (!body || !inner) return undefined;
    const measure = () => {
      const h = focusHeatmapHeight({ bodyClient: body.clientHeight, contentHeight: inner.offsetHeight, rowAreaHeight: heightNow.current, nRows });
      if (h != null) setFocusHeight((prev) => (prev != null && Math.abs(prev - h) < 3 ? prev : h));
    };
    measure();
    window.addEventListener("resize", measure);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(inner);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [focus, nRows]);
  useEffect(() => {
    dispatch(
      singleCellActions.updatePlotInsets({
        left: genomeLeft - GENOME_MARGIN,
        right: containerWidth - genomeLeft - heatWidth - GENOME_MARGIN,
      })
    );
  }, [dispatch, genomeLeft, heatWidth, containerWidth]);

  /* ---- tree width: drag the handle between the tree and the heatmap ---- */
  const startTreeDrag = (event) => {
    event.preventDefault();
    const x0 = event.clientX;
    const w0 = treeWidth;
    let latest = w0;
    const move = (e) => {
      latest = Math.max(TREE_MIN, Math.min(TREE_MAX, w0 + e.clientX - x0));
      setDragTreeWidth(latest);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      dispatch(singleCellActions.updateLayout({ treeWidth: latest }));
      setDragTreeWidth(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const devWidth = heatWidth * pixelRatio;

  /* ---- zoom / pan: same shared domains as the genome view and the cell tracks ---- */
  // With one region shown, wheel/drag previews instantly as a CSS transform of
  // the drawn heatmap and commits the region once the gesture pauses (like the
  // genome tracks); several regions update frame by frame.
  const pendingDomains = useRef(null);
  const frame = useRef(null);
  const commitTimer = useRef(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    pendingDomains.current = null;
    setPreview(null);
  }, [domains]);
  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      if (commitTimer.current) clearTimeout(commitTimer.current);
    },
    []
  );
  const bounds = useMemo(() => [1, genomeLength || defaultDomain?.[1] || 1], [genomeLength, defaultDomain]);
  const pushDomains = (next) => {
    pendingDomains.current = next;
    const tf = heatmapType === "cn" ? previewTransform(domains, next, heatWidth) : null;
    if (tf) {
      setPreview(tf); // the heatmap and the group summary strip above it both take this transform (brief h102)
      if (commitTimer.current) clearTimeout(commitTimer.current);
      commitTimer.current = setTimeout(() => {
        commitTimer.current = null;
        if (pendingDomains.current) dispatch(settingsActions.updateDomains(pendingDomains.current));
      }, 160);
      return;
    }
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (pendingDomains.current) dispatch(settingsActions.updateDomains(pendingDomains.current));
    });
  };
  const currentDomains = () => pendingDomains.current || domains;
  const extentAt = (x) => {
    const extents = domainExtents(currentDomains(), heatWidth, DOMAIN_GAP);
    const k = extents.findIndex(([px0, px1]) => x >= px0 && x < px1);
    return k < 0 ? null : { k, extent: extents[k] };
  };
  const handlePan = ({ dx, startX }) => {
    const hit = extentAt(startX);
    if (!hit) return;
    const [px0, px1, d] = hit.extent;
    const next = [...currentDomains()];
    next[hit.k] = panDomain(d, (-dx * (d[1] - d[0])) / (px1 - px0), bounds);
    pushDomains(next);
  };
  const handleWheelZoom = ({ x, deltaY, deltaMode, pinch }) => {
    const hit = extentAt(x);
    if (!hit) return;
    const [px0, px1, d] = hit.extent;
    const anchor = d[0] + ((x - px0) / (px1 - px0)) * (d[1] - d[0]);
    const next = [...currentDomains()];
    // Same wheel response as the genome plots (d3-zoom).
    next[hit.k] = zoomDomain(d, anchor, wheelZoomFactor({ deltaY, deltaMode, pinch }), bounds);
    pushDomains(next);
  };
  const zoomAll = (factor) =>
    pushDomains(currentDomains().map((d) => zoomDomain(d, (d[0] + d[1]) / 2, factor, bounds)));

  // Wheel zoom listens on the fixed-size box around the heatmap, not the canvas:
  // while a zoom previews, the canvas is CSS-scaled and (zooming out) no longer
  // covers the box, so wheels there would otherwise scroll the page, and x must
  // be measured in the box's (unscaled) coordinates.
  const wheelZoom = useRef(null);
  const wheelNeedsModifierRef = useRef(false);
  wheelNeedsModifierRef.current = Boolean(zoomedByCmd);
  const detachWheel = useRef(null);
  const wheelBox = useCallback((el) => {
    if (detachWheel.current) detachWheel.current();
    detachWheel.current = null;
    if (!el) return;
    const listener = (event) => {
      if (!wheelZoom.current) return;
      if (wheelNeedsModifierRef.current && !(event.metaKey || event.ctrlKey || event.altKey)) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      wheelZoom.current({ x: event.clientX - rect.left, deltaY: event.deltaY, deltaMode: event.deltaMode, pinch: event.ctrlKey });
    };
    el.addEventListener("wheel", listener, { passive: false });
    detachWheel.current = () => el.removeEventListener("wheel", listener);
  }, []);

  const rowOf = useMemo(() => new Map(order.map((id, k) => [id, k])), [order]);
  // row names, group bands (labels of short rows) and type bands (separators) of rows without a tree
  // rows that differ in coverage normalization show it in their label (helpers/coverageNormalization.js)
  const rowNormMixed = useMemo(() => showRowLabels && mixedNormalization(order.map((id) => cellById.get(id)).filter(Boolean)), [showRowLabels, order, cellById]);
  const rowLabels = useMemo(
    () => (showRowLabels ? order.map((id) => rowLabel(cellById.get(id), id, rowNormMixed) + (hmNormOf(layout.hmNorm) && heatmapType === "cn" && rowPloidy(cellById.get(id)) == null ? " · raw CN (no ψ)" : "")) : []),
    [showRowLabels, order, cellById, rowNormMixed, layout.hmNorm, heatmapType]
  );
  const groupBands = useMemo(() => (showRowLabels ? rowBands(order, (id) => cellById.get(id)?.clone_id ?? "") : []), [showRowLabels, order, cellById]);
  // separators between type blocks (graph picker) or cell-group blocks (brief 74: groups with pseudobulk graphs, no tree)
  const hasGroups = Boolean(sc.groups?.length);
  const typeBands = useMemo(
    () => (picker && !hasTree ? rowBands(order, (id) => typeOfCell(cellById.get(id), picker)) : hasGroups && !hasTree ? rowBands(order, (id) => cellById.get(id)?.sc_group ?? "") : []),
    [picker, hasGroups, hasTree, order, cellById]
  );
  // brief 74: the groups' summary rows (pseudobulk graph CN) again as a legible strip above the heatmap (same columns)
  const summaryRowIds = useMemo(() => order.filter(isSummaryId), [order]);
  const selectedRows = useMemo(
    () => new Set(selectedCellIds.map((id) => rowOf.get(id)).filter((r) => r != null)),
    [selectedCellIds, rowOf]
  );
  // Selected rows as contiguous runs, drawn as light overlays (no canvas redraw).
  const selectedRuns = useMemo(() => {
    const rows = [...selectedRows].sort((a, b) => a - b);
    const runs = [];
    rows.forEach((r) => {
      const last = runs[runs.length - 1];
      if (last && r === last[1] + 1) last[1] = r;
      else runs.push([r, r]);
    });
    return runs;
  }, [selectedRows]);
  // brief 82: the rows of the clicked cell's group (cells_bundle groups), outlined as one block per contiguous run
  // brief 95: + every ticked group (whole-clade selection), each outlined
  const groupSel = sc.groupSel;
  const focusGroupRuns = useMemo(() => {
    if (!hasGroups) return [];
    const focusId = selectedCellIds.length ? focusCellOf([], selectedCellIds) : null;
    const gid = focusId != null ? cellById.get(focusId)?.sc_group : null;
    const want = new Set(groupSel || []);
    if (gid != null) want.add(gid);
    if (!want.size) return [];
    const runs = [];
    order.forEach((id, r) => {
      if (!want.has(cellById.get(id)?.sc_group)) return;
      const last = runs[runs.length - 1];
      if (last && r === last[1] + 1) last[1] = r;
      else runs.push([r, r]);
    });
    return runs;
  }, [hasGroups, selectedCellIds, cellById, order, groupSel]);
  // brief 82: the row runs of the cell groups ("group:rows,..."), exposed on the heatmap row for checks (contiguous blocks)
  const groupRunsAttr = useMemo(() => {
    if (!hasGroups) return undefined;
    const runs = [];
    order.forEach((id) => {
      const g = cellById.get(id)?.sc_group ?? "-";
      const last = runs[runs.length - 1];
      if (last && last[0] === g) last[1] += 1;
      else runs.push([g, 1]);
    });
    return runs.map(([g, n]) => `${g}:${n}`).join(",");
  }, [hasGroups, order, cellById]);
  const hoverRow = hoveredCellId != null && rowOf.has(hoveredCellId) ? rowOf.get(hoveredCellId) : null;
  const leafClones = useMemo(
    () => (hasTree ? treeLayout.leaves.map((id) => cellById.get(id)?.clone_id ?? null) : []),
    [hasTree, treeLayout, cellById]
  );
  // final clades: each clade's whole subtree drawn in the clade's color (the "Color cells by" label; shared color map)
  const cfNodeColors = useMemo(() => {
    if (!cfDoc || !hasTree || !cf.treeColor || !CF_FIELDS[cf.colorBy]) return null;
    const field = CF_FIELDS[cf.colorBy];
    const colors = cfFieldColors(field) || {};
    return subtreeGroups(treeLayout, treeLayout.leaves.map((id) => cellById.get(id)?.[field] ?? null)).map((g) => (g != null ? colors[g] || null : null));
  }, [cfDoc, hasTree, cf.treeColor, cf.colorBy, treeLayout, cellById, cfFieldColors]);
  const selectedLeafRange = useMemo(() => {
    if (!hasTree || !selectedRows.size) return null;
    const rows = [...selectedRows];
    const lo = Math.min(...rows);
    const hi = Math.max(...rows);
    // Only shade when the selection is one contiguous block of tree rows.
    return hi - lo + 1 === rows.length && hi < treeLayout.leaves.length ? [lo, hi] : null;
  }, [hasTree, selectedRows, treeLayout]);

  /* ---- mutation matrix shared by the SNV view and the side panel ---- */
  const snvRows = useMemo(() => (snvReady ? rowMap(order, snv.data.cells) : null), [snvReady, order, snv]);
  // Which sites to show (shared with the signature panel through the layout):
  // by where they map on the tree, CellPhy input only, OncoKB drivers only.
  const { snvCategories, snvCellphyOnly: cellphyOnly, snvDriversOnly: driversOnly, snvSiteIds, snvMinCladeScore, snvSelected, snvSelectedOnly } = layout;
  const setSnvCategories = (value) => dispatch(singleCellActions.updateLayout({ snvCategories: value }));
  const setCellphyOnly = (value) => dispatch(singleCellActions.updateLayout({ snvCellphyOnly: value }));
  const setDriversOnly = (value) => dispatch(singleCellActions.updateLayout({ snvDriversOnly: value }));
  const nDrivers = useMemo(() => (snvReady ? snv.data.variants.filter((v) => v.driver).length : 0), [snvReady, snv]);
  const categoryCounts = useMemo(() => {
    const counts = {};
    if (snvReady) snv.data.variants.forEach((v) => v.category && (counts[v.category] = (counts[v.category] || 0) + 1));
    return counts;
  }, [snvReady, snv]);
  const hasCategories = Object.keys(categoryCounts).length > 0;
  // copy number at each site in its carrier cells (amplified SNVs: CN >= 4 with >= 1.5 mutant copies)
  const snvCn = useMemo(() => (snvReady && cn.status === "ok" ? snvCopyNumber(snv.data, cn.data, { allelic: allelic.status === "ok" ? allelic.data : null }) : null), [snvReady, snv, cn, allelic]);
  const nAmplified = useMemo(() => (snvCn ? snvCn.filter((x) => x?.amplified).length : 0), [snvCn]);
  const amplifiedOnly = Boolean(layout.snvAmplifiedOnly);
  // the file tree (anchors for branch SNVs, and the tree the phylogeny-fit metrics are scored on)
  const fullTreeLayout = useMemo(
    () => (tree.status === "ok" && tree.method === "file" && tree.data?.source ? layoutTree(tree.data.source) : null),
    [tree]
  );
  const { fit: snvFit, busy: snvFitBusy } = useTreeSiteFit(snvReady ? snv.data : null, fullTreeLayout || treeLayout);
  const snvAnnot = useSnvAnnot(snvReady ? snv.data : null, null, snvFit);
  const snvTrackProps = useSnvTracks(snvAnnot);
  const snvAnnotFilter = layout.snvAnnotFilter;
  const snvColumns = useMemo(() => {
    if (!snvReady) return [];
    const all = snvOrder === "tree" ? treeColumnOrder(snv.data, treeLayout, snvRows) : snvColumnOrder(snv.data, snvOrder);
    const filtered = filterSnvColumns(snv.data, all, { snvCategories, snvCellphyOnly: cellphyOnly, snvDriversOnly: driversOnly, snvSiteIds, snvMinCladeScore, snvAnnotFilter, annot: snvAnnot, snvSelected, snvSelectedOnly });
    const out = amplifiedOnly && snvCn ? filtered.filter((c) => snvCn[c]?.amplified) : filtered;
    if (all.placement) Object.defineProperty(out, "placement", { value: all.placement, enumerable: false, configurable: true });
    return out;
  }, [snvReady, snv, snvOrder, treeLayout, snvRows, snvCategories, cellphyOnly, driversOnly, snvSiteIds, snvSelected, snvSelectedOnly, snvMinCladeScore, amplifiedOnly, snvCn, snvAnnotFilter, snvAnnot]);
  // zoomed out, tree-ordered columns are binned per branch (helpers/singleCell/matrix.js groupedColumnBins)
  const snvBinKeys = useMemo(() => (snvOrder === "tree" && snvColumns.placement ? snvColumns.map((c) => snvColumns.placement[c]) : null), [snvOrder, snvColumns]);
  const [snvHeader, setSnvHeader] = useState(null);
  const [besideHeader, setBesideHeader] = useState(null); // annotation strips above the SNV matrix beside the heatmap

  // SNVs per branch: sites placed on the file tree by their anchors (needs tree.nwk)
  // anchors belong to the pipeline tree: not drawn on a tree of another topology (trees/index.json drawable entries)
  const drawnSameTopology = sameTopologyAsBase(sc.treeVariant, sc.altTrees?.data);
  const canShowBranchSnvs = Boolean(fullTreeLayout && hasTree && snvReady && hasAnchors(snv.data) && drawnSameTopology);
  const showBranchSnvs = canShowBranchSnvs && Boolean(layout.branchSnvs);
  // "Paint on tree" from the selection bar counts only the selected mutations on the branches
  const paintSelected = Boolean(layout.snvPaintSelected) && snvSelected?.length > 0;
  const branchColumns = useMemo(() => (paintSelected && snvReady ? idsToColumns(snv.data, snvSelected) : snvColumns), [paintSelected, snvReady, snv, snvSelected, snvColumns]);
  const snvsByBranch = useMemo(
    () => (showBranchSnvs ? branchVariants(snv.data, branchColumns, treeLayout, fullTreeLayout) : null),
    [showBranchSnvs, snv, branchColumns, treeLayout, fullTreeLayout]
  );
  // the selection is part of the URL (snsel=<site ids>): read once when the matrix loads, then kept in step
  const snselRead = useRef(false);
  useEffect(() => {
    if (!snvReady || snselRead.current) return;
    snselRead.current = true;
    try {
      const ids = knownIds(snv.data, parseSnsel(new URL(window.location.href).searchParams.get(SNSEL_PARAM)));
      if (ids.length) dispatch(singleCellActions.updateLayout({ snvSelected: ids }));
    } catch (error) {
      // no window: nothing to read
    }
  }, [snvReady, snv, dispatch]);
  useEffect(() => {
    if (!snselRead.current || !sc.patient) return;
    try {
      const url = new URL(window.location.href);
      const value = serializeSnsel(snvSelected);
      if (value) url.searchParams.set(SNSEL_PARAM, value);
      else url.searchParams.delete(SNSEL_PARAM);
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
    } catch (error) {
      // no window / history: the selection still lives in redux
    }
  }, [snvSelected, sc.patient]);
  const branchCounts = useMemo(
    () => (snvsByBranch ? new Map([...snvsByBranch].map(([k, v]) => [k, v.length])) : null),
    [snvsByBranch]
  );
  const [driverHover, setDriverHover] = useState(null);
  // the Drivers layer and its selection live in the URL (heatmap=drivers&drvpreset=..&drvadd=..), so a link reopens the same view
  useEffect(() => {
    if (!sc.patient) return; // a deep link is read when the patient loads
    try {
      const url = new URL(window.location.href);
      SELECTION_PARAMS.forEach((k) => url.searchParams.delete(k));
      DRIVER_LAYOUT_PARAMS.forEach((k) => url.searchParams.delete(k));
      SPLIT_PARAMS.forEach((k) => url.searchParams.delete(k));
      Object.entries(splitToSearch(layout, panelsPresent)).forEach(([k, v]) => url.searchParams.set(k, v));
      if (heatmapType === "drivers" || showCnDrivers) {
        if (heatmapType === "drivers") url.searchParams.set("heatmap", "drivers");
        else if (url.searchParams.get("heatmap") === "drivers") url.searchParams.delete("heatmap");
        Object.entries(serializeSelection(driverLayer.selection)).forEach(([k, v]) => url.searchParams.set(k, v));
        // drvw=<px per driver column> (absent = auto fit); cndrv=1 = drivers beside the copy-number heatmap
        Object.entries(driverLayoutToSearch({ heatmapType, driverColPx: layout.driverColPx, cnDrivers: showCnDrivers, driverSnvView: layout.driverSnvView })).forEach(([k, v]) => url.searchParams.set(k, v));
      } else if (url.searchParams.get("heatmap") === "drivers") url.searchParams.delete("heatmap");
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
    } catch (error) {
      // no window / history: the selection still lives in redux
    }
  }, [heatmapType, showCnDrivers, layout.driverColPx, layout.driverSnvView, layout.cnw, layout.drvbw, layout.snbw, panelsPresent.join(), driverLayer.selection, sc.patient]);
  // Junction CN focus (filter + sort) lives in the URL (heatmap=junctions&jcf=all|view|walk:<id>&jsort=carriers)
  useEffect(() => {
    if (!sc.patient) return;
    try {
      const url = new URL(window.location.href);
      JUNCTION_FOCUS_PARAMS.forEach((k) => url.searchParams.delete(k));
      Object.entries(junctionFocusToSearch({ heatmapType, junctionFilter: layout.junctionFilter, junctionSort: layout.junctionSort })).forEach(([k, v]) => url.searchParams.set(k, v));
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
    } catch (error) {
      // no window / history: the choice still lives in redux
    }
  }, [heatmapType, layout.junctionFilter, layout.junctionSort, sc.patient]);
  // Drivers layer: label of the driver(s) arising on each branch
  const driverMarks = useMemo(() => {
    if (!(heatmapType === "drivers" || showCnDrivers) || !layout.driverBranches || !treeLayout) return null;
    const marks = driverBranchMarks(driverLayer.shown.filter((d) => d.somatic), treeLayout);
    return new Map([...marks].map(([k, v]) => [k, branchMarkText(v)]));
  }, [heatmapType, showCnDrivers, layout.driverBranches, treeLayout, driverLayer.shown]);
  const patientClades = usePatientClades();
  const canShowClades = patientClades.status === "ok" && hasTree && patientClades.data.clades.length > 0;
  const cladeLabels = useMemo(
    () => {
      if (!(canShowClades && layout.cladeOverlay)) return null;
      const m = cladeNodeLabels(treeLayout, patientClades.data.clades);
      namedGroupLabels(treeLayout, patientClades.data.named_groups).forEach((v, k) => m.set(k, v)); // figure names (EC1, CI, ...) win over SNV counts
      return m;
    },
    [canShowClades, layout.cladeOverlay, treeLayout, patientClades]
  );
  const [branchNode, setBranchNode] = useState(null);
  const [siteDrawer, setSiteDrawer] = useState(null);
  useEffect(() => setBranchNode(null), [treeLayout]);
  const snvMax = useMemo(() => (snvReady ? snvMetricMax(snv.data, snvMetric) : 1), [snvReady, snv, snvMetric]);
  const chromosomeOfVariant = useCallback((c) => snv.data?.variants[c]?.chromosome ?? null, [snv]);

  /* ---- copy number: total from complex.json, major/minor from allelic.json ---- */
  const cnSource = cnMode === "total" ? cn : allelic;
  const cnColor = useMemo(() => cnColorer(palette, cnMode), [palette, cnMode]);
  // ploidy normalization (brief 63; URL hmnorm=ploidy): log2(CN / psi) per row on a diverging scale, rows without psi raw
  const hmNorm = heatmapType === "cn" ? hmNormOf(layout.hmNorm) : null;
  const darkPlots = isDarkPlots();
  const normColor = useMemo(() => (hmNorm ? ploidyNormColorer(cnColor, cnColorer(palette, cnMode)(NaN), cnMode, darkPlots) : null), [hmNorm, cnColor, palette, cnMode, darkPlots]);
  const rowPloidies = useMemo(() => order.map((id) => rowPloidy(cellById.get(id))), [order, cellById]);
  const nRawRows = useMemo(() => (hmNorm ? rowPloidies.filter((p) => p == null).length : 0), [hmNorm, rowPloidies]);

  /* ---- junction columns can be zoomed (wheel/drag/double-click) like the mutation panel ---- */
  const [jRange, setJRange] = useState(null);
  const jFilterChoice = layout.junctionFilter || null; // {mode, walkId} from the toolbar / ?jcf=; null = automatic
  const jSort = layout.junctionSort === "carriers" ? "carriers" : "pos";
  const walkList = sc.walks?.status === "ok" ? sc.walks.data.walks || [] : [];
  const jWalkOptions = useMemo(() => walkOptions(walkList), [walkList]);
  /* ---- "Zoom to amplicons": the walks' intervals as side-by-side domains (layout.ampZoom, URL ampzoom=1); off restores the earlier range ---- */
  const ampBase = useMemo(
    () => (sc.walks?.status === "ok" ? ampliconRegions(sc.walks.data.walks, chromoBins) : { domains: [], regions: [], reason: sc.walks?.status === "missing" ? "walks.json is not exported for this report" : "amplicon walks not loaded" }),
    [sc.walks, chromoBins]
  );
  // region labels: candidate genes whose coordinates (hg38 gene models) fall inside the region; locus text without models
  const ampChroms = useMemo(() => [...new Set(ampBase.regions.map((r) => r.chr))].filter((c) => chromoBins?.[c]).map((c) => ({ chromosome: c, startPlace: chromoBins[c].startPlace })), [ampBase, chromoBins]);
  const ampModels = useGeneModels(layout.ampZoom ? ampChroms : [], "hg38");
  const ampRegions = useMemo(() => ({ ...ampBase, regions: labelRegions(ampBase.regions, ampModels.genes) }), [ampBase, ampModels.genes]);
  const ampKey = JSON.stringify(ampRegions.domains);
  const ampZoom = Boolean(layout.ampZoom) && ampRegions.domains.length > 0;
  const savedDomains = useRef(null);
  useEffect(() => {
    if (ampZoom) {
      if (!savedDomains.current) savedDomains.current = domains;
      dispatch(settingsActions.updateDomains(ampRegions.domains));
    } else if (savedDomains.current) {
      dispatch(settingsActions.updateDomains(savedDomains.current));
      savedDomains.current = null;
    }
    // domains deliberately not a dependency: panning inside the amplicon view must not reset it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ampZoom, ampKey]);
  const toggleAmpZoom = () => dispatch(singleCellActions.updateLayout({ ampZoom: ampZoom ? null : true }));
  // "Zoom to an amplicon" (brief ho): one amplicon / ecDNA (or a combination) at a time; "Whole genome" goes back
  const ampZoomOn = scDefaults?.ampliconZoom === true; // per dataset (scDefaults.ampliconZoom)
  const ampOptions = useMemo(() => (ampZoomOn ? ampliconOptions(sc.ampliconCatalog?.status === "ok" ? sc.ampliconCatalog.data : null, walkList) : []), [ampZoomOn, sc.ampliconCatalog, walkList]);
  const [ampPick, setAmpPick] = useState(null);
  useEffect(() => setAmpPick(null), [sc.patient]);
  const pickAmplicon = (value) => {
    if (!value || value === "genome") {
      setAmpPick(null);
      if (ampZoom) dispatch(singleCellActions.updateLayout({ ampZoom: null }));
      if (defaultDomain) dispatch(settingsActions.updateDomains([defaultDomain]));
      return;
    }
    const o = ampOptions.find((x) => x.value === value);
    const d = optionDomains(o, chromoBins);
    if (!d.length) return;
    setAmpPick(value);
    if (ampZoom) dispatch(singleCellActions.updateLayout({ ampZoom: null }));
    dispatch(settingsActions.updateDomains(d));
  };
  // one-click jumps (catalog `buttons: true`, e.g. the droplet Hi-C cell lines: EGFR, MYC, MDM2 and all three) and the
  // ?ampsel=<id> link: the genome view (and the Hi-C maps that follow it) jump to that amplicon
  const ampButtons = sc.ampliconCatalog?.status === "ok" && sc.ampliconCatalog.data?.buttons && ampOptions.length <= 8;
  const ampselApplied = useRef(null);
  useEffect(() => {
    const want = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ampsel") : null;
    if (!want || !chromoBins || !ampOptions.length || ampselApplied.current === `${sc.patient?.caseReportId}|${want}`) return;
    if (!ampOptions.some((o) => o.value === want)) return;
    ampselApplied.current = `${sc.patient?.caseReportId}|${want}`;
    pickAmplicon(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ampOptions, chromoBins, sc.patient]);
  const ampQuick = ampButtons ? (
    <Space size={4} wrap data-amp-buttons>
      {ampOptions.map((o) => (
        <Tooltip key={o.value} title={o.label}>
          <Button size="small" type={ampPick === o.value ? "primary" : "default"} onClick={() => pickAmplicon(o.value)}>
            {o.short || o.value}
          </Button>
        </Tooltip>
      ))}
      <Button size="small" type={!ampPick ? "primary" : "default"} onClick={() => pickAmplicon("genome")}>
        Whole genome
      </Button>
    </Space>
  ) : null;
  const ampPicker = ampOptions.length ? (
    <Select
      size="small"
      showSearch
      optionFilterProp="label"
      style={{ width: 280 }}
      placeholder="Zoom to an amplicon…"
      value={ampPick || undefined}
      onChange={pickAmplicon}
      aria-label="Zoom to an amplicon"
      options={[{ value: "genome", label: "Whole genome" }, ...ampOptions.map(({ value, label, title }) => ({ value, label, title }))]}
      popupMatchSelectWidth={false}
    />
  ) : null;
  const jStats = useMemo(() => (junctions.status === "ok" ? junctionStats(junctions.data) : []), [junctions]);
  const jZoomed = isZoomed(domains, defaultDomain);
  const jChoiceOk = jFilterChoice && (jFilterChoice.mode !== "walk" || walkList.some((w) => `${w.id}` === `${jFilterChoice.walkId}`));
  const jFilter = effectiveFilter(jChoiceOk ? jFilterChoice : null, jZoomed);
  const jCols = useMemo(
    () => (junctions.status === "ok" ? junctionColumns(junctions.data, { filter: jFilter, domains, walks: walkList, sort: jSort, stats: jStats }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [junctions, jFilter.mode, jFilter.walkId, domains, sc.walks, jSort, jStats]
  );
  const nJunctions = jCols.length;
  useEffect(() => setJRange(null), [nJunctions, jFilter.mode, jFilter.walkId, jSort]);
  const jRangeRef = useRef(null);
  jRangeRef.current = jRange || [0, nJunctions];
  const setJunctionRange = (start, span) => {
    const size = Math.max(Math.min(3, nJunctions), Math.min(nJunctions, Math.round(span)));
    const s = Math.max(0, Math.min(nJunctions - size, Math.round(start)));
    setJRange(s === 0 && size === nJunctions ? null : [s, s + size]);
  };
  const junctionWheel = (e) => {
    const [s, eEnd] = jRangeRef.current;
    const span = eEnd - s;
    const next = span * wheelZoomFactor(e);
    const f = e.x / heatWidth;
    setJunctionRange(s + f * span - f * next, next);
  };
  const junctionDrag = ({ dx }) => {
    const [s, eEnd] = jRangeRef.current;
    setJunctionRange(s - (dx * (eEnd - s)) / heatWidth, eEnd - s);
  };
  wheelZoom.current = heatmapType === "cn" ? handleWheelZoom : heatmapType === "junctions" ? junctionWheel : null;

  /* ---- driver columns: wheel / pinch zoom, drag to pan, reset (standalone layer and the block beside CN) ---- */
  const driverZoomAt = (frac, factor) => {
    if (!driverViewNow?.count) return;
    const next = zoomRange([driverViewNow.start, driverViewNow.end], driverEntries.length, frac, factor);
    setDriverRange(next);
    if (layout.driverColPx) dispatch(singleCellActions.updateLayout({ driverColPx: null })); // zooming fits the view to the width
  };
  const driverWheel = (e) => driverZoomAt(e.x / Math.max(1, driverViewNow?.width || 1), wheelZoomFactor(e));
  const driverDrag = ({ dx }) => {
    if (!driverViewNow?.count) return;
    setDriverRange(panRange([driverViewNow.start, driverViewNow.end], driverEntries.length, dx, driverViewNow.width));
  };
  // drag the left edge of the block beside CN: moving left widens it (a fixed px per column)
  const driverWheelRef = useRef(null);
  driverWheelRef.current = driverWheel;
  const detachDriverWheel = useRef(null);
  const driverWheelBox = useCallback((el) => {
    if (detachDriverWheel.current) detachDriverWheel.current();
    detachDriverWheel.current = null;
    if (!el) return;
    const listener = (event) => {
      if (wheelNeedsModifierRef.current && !(event.metaKey || event.ctrlKey || event.altKey)) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      driverWheelRef.current({ x: event.clientX - rect.left, deltaY: event.deltaY, deltaMode: event.deltaMode, pinch: event.ctrlKey });
    };
    el.addEventListener("wheel", listener, { passive: false });
    detachDriverWheel.current = () => el.removeEventListener("wheel", listener);
  }, []);

  /* ---- Drivers layer matrix (standalone, or beside the copy-number heatmap): the visible columns only ---- */
  const driverCnColor = useMemo(() => cnColorer(palette, "total"), [palette]);
  const driverMatrix = useMemo(() => {
    if (!(heatmapType === "drivers" || showCnDrivers) || !driverVisible.length || !driverViewNow) return null;
    const colors = {};
    Object.entries(driverColors()).forEach(([k, hex]) => (colors[k] = packRGBA(hexToRgb(hex))));
    const states = driverVisible.map((c) => c.states);
    const snvView = layout.driverSnvView === "call" ? "call" : "vaf";
    const matrixWidth = driverViewNow.width;
    const colorAt = (r, c) => {
      const d = driverVisible[c]?.entry;
      const v = states[c]?.[r];
      if (!d) return stripBlank;
      if (d.cls === "snv") {
        const vaf = snvView === "vaf" ? driverVisible[c].vafs?.[r] : undefined;
        const kind = snvVafCell(v, vaf);
        if (kind === "vaf") return vafRGBA(vaf);
        if (kind === "none" && snvView === "vaf") return colors.noCoverage;
      }
      if (d.cls === "snv") return v === 4 ? colors.bothHit : v === 3 ? colors.loss : v === 2 ? colors.mutant : v === 1 ? colors.wildtype : colors.noCoverage;
      if (d.cls === "amp" || d.cls === "homdel") return driverCnColor(v);
      if (d.cls === "fusion") return v === 3 ? colors.both : v === 2 ? colors.rna : v === 1 ? colors.dna : stripBlank;
      return v ? colors.complex : stripBlank;
    };
    return {
      cols: discreteColumnLookup(driverVisible.length, Math.floor(matrixWidth * pixelRatio)),
      axis: { spans: [], separators: [] },
      width: matrixWidth,
      colorAt,
      describe: (r, c) => {
        const col = driverVisible[c];
        const d = col?.entry;
        if (!d || c < 0) return null;
        const v = states[c][r];
        const state =
          d.cls === "snv"
            ? snvStateLabel(d, v)
            : d.cls === "amp" || d.cls === "homdel"
            ? Number.isFinite(v) ? `copy number ${v}` : t("components.single-cell.no-file")
            : d.cls === "fusion"
            ? v === 3 ? "DNA + RNA" : v === 2 ? "RNA only" : v === 1 ? "DNA" : "not seen"
            : v ? "carrier" : "no";
        return [
          ["Driver", col.label],
          ...(col.members.length > 1 ? [["Same CN pattern", col.genes.join(", ")]] : []),
          ["Class", classLabel(d)],
          ...(d.tier != null ? [["Tier", d.tier]] : []),
          ["Carriers", d.rescued ? `${d.n} of ${d.rescue.covered} covered tumour cells (${d.rescue.nTumour ? `${Math.round(100 * (d.rescue.coverage || 0))}% of ${d.rescue.nTumour} tumour cells covered` : "coverage n/a"})` : `${d.n} cells${d.subclonal ? " (subclonal)" : " (clonal)"}`],
          ...(d.twoHit ? [["Two hits", d.twoHit.text]] : []),
          ...(d.rescued ? [["Evidence", rescueText(d)]] : []),
          ...(d.cls === "snv" && snvView === "vaf" && !col.vafs ? [["Colour", "call (no per-cell alt / depth counts for this row)"]] : []),
          ...(d.cls === "snv" && col.vafs ? [["VAF", Number.isFinite(col.vafs[r]) ? col.vafs[r].toFixed(2) : "no coverage"]] : []),
          ["This cell", state],
        ];
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heatmapType, showCnDrivers, driverVisible, driverViewNow?.width, pixelRatio, t, snv, snvRows, cn, stripBlank, driverCnColor, layout.driverSnvView]);

  /* ---- active matrix (copy number or junctions): column lookup, colour, axis ---- */
  const active = useMemo(() => {
    if (heatmapType === "cn" && cnSource.status === "ok") {
      const { rows } = cnSource.data;
      const map = rowMap(order, cnSource.data.cells);
      const valuesOf = (row) => (cnMode === "major" ? row.major : cnMode === "minor" ? row.minor : row.values);
      const lookups = new Map();
      const colsFor = (r) => {
        const p = map[r];
        if (p < 0 || !rows[p]) return null;
        if (!lookups.has(p)) {
          lookups.set(
            p,
            // amplicon zoom: a pixel shows the highest copy number of the segments it covers, so a focal segment narrower than a pixel stays visible
            ampZoom
              ? genomicColumnLookupMax(rows[p].binIndex, valuesOf(rows[p]), domains, devWidth, DOMAIN_GAP * pixelRatio).cols
              : genomicColumnLookup(rows[p].binIndex, domains, devWidth, DOMAIN_GAP * pixelRatio).cols
          );
        }
        return lookups.get(p);
      };
      const axis = chromosomeSpans(chromoBins, domainExtents(domains, heatWidth, DOMAIN_GAP));
      const label = t(`components.single-cell.cn-mode.${cnMode}`);
      return {
        cols: colsFor,
        axis,
        colorAt: normColor ? (r, c) => normColor(valuesOf(rows[map[r]])[c], rowPloidies[r]) : (r, c) => cnColor(valuesOf(rows[map[r]])[c]),
        describe: (r, c) => {
          const p = map[r];
          if (p < 0 || !rows[p]) return [[label, t("components.single-cell.no-file")]];
          if (c < 0) return null;
          const v = valuesOf(rows[p])[c];
          const out = [
            [t("components.single-cell.tooltip.segment"), binLabel(rows[p].binIndex, c)],
            [label, Number.isFinite(v) ? v : "not available (no copy number for this bin, or masked)"],
          ];
          if (normColor) {
            const psi = rowPloidies[r];
            const l2 = ploidyLog2(v, psi, cnMode);
            const ref = cnMode === "total" ? "ψ" : "ψ/2";
            out.push([
              `log2(CN / ${ref})`,
              l2 === null ? "raw CN shown (no ploidy for this row)" : Number.isNaN(l2) ? "not available" : `${l2 === -Infinity ? "-inf (CN 0)" : l2.toFixed(2)} (ψ ${psi.toFixed(2)})`,
            ]);
          }
          return out;
        },
      };
    }
    if (heatmapType === "junctions" && junctions.status === "ok") {
      const m = junctions.data;
      const map = rowMap(order, m.cells);
      const [js, je] = jRange || [0, m.junctions.length];
      const columnOrder = jCols.slice(js, je);
      const disc = discreteColumnLookup(columnOrder.length, devWidth);
      const cols = Int32Array.from(disc, (k) => (k < 0 ? -1 : columnOrder[k]));
      const axis = discreteGroups(columnOrder, (i) => m.junctions[i].chromosome1, heatWidth);
      return {
        cols,
        axis,
        colorAt: (r, c) => {
          const p = map[r];
          return p < 0 ? MISSING_RGBA : junctionRGBA(m.cn[p][c], m.maxCn);
        },
        describe: (r, c) => {
          const p = map[r];
          if (p < 0 || c < 0) return null;
          const j = m.junctions[c];
          const value = m.cn[p][c];
          return [
            ["Junction", `${junctionLabel(j)} · ${jStats[c]?.n ?? 0} cells · median CN ${Number.isFinite(jStats[c]?.median) ? jStats[c].median : "not available"}`],
            [
              t("components.single-cell.tooltip.breakpoints"),
              `${j.chromosome1}:${j.position1.toLocaleString()}${j.strand1} → ${j.chromosome2}:${j.position2.toLocaleString()}${j.strand2}`,
            ],
            ...(j.class ? [[t("components.single-cell.tooltip.type"), j.class]] : []),
            [t("components.single-cell.tooltip.junction-cn"), Number.isFinite(value) ? value : t("components.single-cell.no-file")],
          ];
        },
      };
    }
    if (heatmapType === "drivers" && driverMatrix) return driverMatrix;
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ampZoom, heatmapType, cnSource, cnMode, cnColor, normColor, rowPloidies, junctions, jRange, jCols, jStats, order, domains, heatWidth, devWidth, pixelRatio, chromoBins, t, driverMatrix, snv, snvRows, cn, stripBlank]);

  const annotationCols = useMemo(() => {
    const stacked = showSignature && signatureMode === "stacked";
    if (!showPloidy && !showTmb && !stacked) return discreteColumnLookup(nAnnotation, annotationWidth * pixelRatio);
    // strips left of the bar columns; each bar region is masked per row to the bar length
    const total = Math.floor(annotationWidth * pixelRatio);
    const barPx = Math.round(ANNOTATION_COLUMN * 3 * pixelRatio);
    const stripPx = total - (showPloidy ? barPx : 0) - (showTmb ? barPx : 0);
    const base = discreteColumnLookup(nAnnotation, stripPx);
    return (r) => {
      const out = new Int32Array(total).fill(-1);
      out.set(base, 0);
      const cell = cellById.get(order[r]);
      if (stacked) {
        const x0 = Math.round(signatureColumn * ANNOTATION_COLUMN * pixelRatio);
        const x1 = Math.round((signatureColumn + 1) * ANNOTATION_COLUMN * pixelRatio);
        signatureSegments(signatureFits.get(order[r]), x1 - x0).forEach((part) => {
          const code = nAnnotation + 4 + (part.signature === "Other" ? signatureNames.length : signatureNames.indexOf(part.signature));
          out.fill(code, x0 + part.x, x0 + part.x + part.width);
        });
      }
      // lit bar (column nAnnotation / nAnnotation + 2) over a faint full-width track (+ 1 / + 3), so length reads against the axis
      if (showPloidy) {
        const n = barPixels(ploidyBarFraction(cell?.ploidy, ploidyMax), barPx - 2);
        for (let x = 1; x < barPx - 1; x += 1) out[stripPx + x] = x <= n ? nAnnotation : nAnnotation + 1;
      }
      if (showTmb) {
        const n = barPixels(tmbBarFraction(tmbMap.get(order[r])?.tmb_corrected, tmbMax), barPx - 2);
        const x0 = stripPx + (showPloidy ? barPx : 0);
        for (let x = 1; x < barPx - 1; x += 1) out[x0 + x] = x <= n ? nAnnotation + 2 : nAnnotation + 3;
      }
      return out;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nAnnotation, annotationWidth, pixelRatio, showPloidy, showTmb, cellById, order, ploidyMax, tmbMap, tmbMax, ANNOTATION_COLUMN, showSignature, signatureMode, signatureColumn, signatureFits, signatureNames]);
  const annotationColor = useCallback(
    (r, c) => {
      if (c >= nAnnotation + 4) {
        const name = signatureNames[c - nAnnotation - 4];
        return packRGBA(hexToRgb(name ? signatureColor(name, layout.theme) : "#bdbdbd"));
      }
      if (showTmb && c === nAnnotation + 3) return packRGBA(hexToRgb(TMB_TRACK));
      if (showTmb && c === nAnnotation + 2) return packRGBA(hexToRgb(tmbBarColor(tmbMap.get(order[r]))));
      if (showPloidy && c === nAnnotation + 1) return packRGBA(hexToRgb(PLOIDY_TRACK));
      if (showPloidy && c === nAnnotation) {
        return packRGBA(hexToRgb(ploidyDeviationColor(ploidyDeviation(cellById.get(order[r])?.ploidy, modalPl))));
      }
      // ploidy-normalized heatmap: rows without a ploidy (drawn in raw CN) carry a magenta mark in the first strip
      if (c === 0) return selectedRows.has(r) ? SELECTED_RGBA : hmNorm && rowPloidies[r] == null ? RAW_CN_MARK_RGBA : stripBlank;
      const cell = cellById.get(order[r]);
      if (c === signatureColumn) {
        const name = dominantSignature(signatureFits.get(order[r]));
        return name ? packRGBA(hexToRgb(signatureColor(name, layout.theme))) : stripBlank;
      }
      if (c === 1) {
        const clone = cell?.clone_id;
        return clone != null && cloneColors[clone] ? packRGBA(hexToRgb(cloneColors[clone])) : stripBlank;
      }
      const f = annotationFields[c - 2];
      if (f == null) return expressionRGBA(expression.values?.[order[r]], expression.max);
      const hex = annotationLevels[f]?.[`${cell?.[f] ?? ""}`];
      return hex ? packRGBA(hexToRgb(hex)) : stripBlank;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedRows, cellById, order, cloneColors, expression, annotationLevels, annotationFields.join("|"), stripBlank, showPloidy, showTmb, tmbMap, nAnnotation, modalPl, signatureColumn, signatureFits, signatureNames, layout.theme, hmNorm, rowPloidies]
  );

  /* ---- groups for RNA comparisons from the current (tree / heatmap) selection ---- */
  const scaGroups = useSelector((state) => state.ScAnalysis.groups);
  const setTreeGroup = (side, rest = false) => {
    const chosen = new Set(selectedCellIds);
    const ids = rest ? order.filter((id) => !chosen.has(id)) : [...selectedCellIds];
    const label = rest
      ? t("components.single-cell.groups.rest-label")
      : t("components.single-cell.groups.tree-label", { count: ids.length });
    dispatch(scaActions.setGroup(side, ids.length ? [{ patient: sc.patient?.caseReportId, cells: ids }] : [], label, "tree"));
  };

  /* ---- selection ---- */
  const setSelection = (ids) => dispatch(singleCellActions.updateSelection(ids));

  const summaryStrip = useMemo(
    () => (heatmapType === "cn" && active && summaryRowIds.length
      ? { rows: summaryRowIds.map((id) => { const c = cellById.get(id); return { id, row: rowOf.get(id), clone: c?.clone_id, label: c?.clone_id ?? id, title: c?.label || id }; }) }
      : null),
    [heatmapType, active, summaryRowIds, cellById, rowOf]
  );
  // brief h102: stable accessors, so the strip redraws with the heatmap's matrix only (not on every pan-preview render)
  const summaryAccess = useMemo(
    () => (summaryStrip ? subsetRows(active.cols, active.colorAt, summaryStrip.rows.map((r) => r.row)) : null),
    [summaryStrip, active]
  );
  const handleRowClick = ({ row }, event) => {
    const id = order[row];
    if (event.shiftKey && anchorRow.current != null) {
      const [a, b] = [anchorRow.current, row].sort((x, y) => x - y);
      setSelection([...selectedCellIds, ...order.slice(a, b + 1)]);
    } else if (isMulti(event)) {
      setSelection(
        selectedCellIds.includes(id)
          ? selectedCellIds.filter((c) => c !== id)
          : [...selectedCellIds, id]
      );
    } else {
      setSelection([id]);
    }
    anchorRow.current = row;
  };

  // brief 95: a click on a group's label / colored bar / summary label picks the whole group (Ctrl / Cmd / Shift adds or removes)
  const handleGroupClick = ({ row }, event) => {
    const gid = cellById.get(order[row])?.sc_group;
    if (gid == null) {
      handleRowClick({ row }, event);
      return;
    }
    const cur = sc.groupSel || [];
    const multi = event && (isMulti(event) || event.shiftKey);
    const next = multi ? (cur.includes(gid) ? cur.filter((g) => g !== gid) : [...cur, gid]) : [gid];
    dispatch(singleCellActions.updateGroupSelection(next));
  };

  const handleTreeSelect = ([a, b], event) => {
    if (a === b) {
      handleRowClick({ row: a }, event);
      return;
    }
    const clade = order.slice(a, b + 1);
    setSelection(isMulti(event) || event.shiftKey ? [...selectedCellIds, ...clade] : clade);
  };

  /* ---- final clades: pick a clade or lineage -> select its cells (all panels follow the selection) ---- */
  const pickClade = (value) => {
    if (!cfDoc || !value) {
      dispatch(singleCellActions.updateLayout({ cfPicked: null }));
      return;
    }
    const full = sc.order || order;
    let ids = [];
    if (`${value}`.startsWith("group:")) {
      // "group:<label key>:<id>": every cell carrying that per-cell label (clade, lineage, flat clade ...)
      const rest = `${value}`.slice(6);
      const k = rest.indexOf(":");
      ids = groupMembers(cfDoc, rest.slice(0, k), rest.slice(k + 1), full);
    } else if (`${value}`.startsWith("lineage:")) {
      const l = (cfDoc.lineages || [])[Number(`${value}`.slice(8))];
      const set = new Set((l?.members || []).map(String));
      ids = full.filter((id) => set.has(`${id}`));
    } else {
      ids = drawnMembers(cfDoc.clades.find((c) => c.id === value), full);
    }
    dispatch(singleCellActions.updateLayout({ cfPicked: value }));
    setSelection(ids);
  };
  const cfLineageLines = (l) => [
    ["Lineage", l.name],
    ["Cells", `${l.cells}`],
    ["Monophyletic", l.monophyletic === false ? "no" : l.monophyletic ? "yes" : "not available"],
    ...(l.relation ? [["On the clades", l.relation]] : []),
  ];
  const rowRange = (ids) => {
    const set = new Set(ids.map(String));
    let a = -1;
    let b = -1;
    order.forEach((id, i) => {
      if (!set.has(`${id}`)) return;
      if (a < 0) a = i;
      b = i;
    });
    return a < 0 ? null : [a, b];
  };

  /* ---- hover: tooltip here, highlighted cell shared with the tree and UMAP ---- */
  const hoveredRef = useRef(null);
  const [hoverRange, setHoverRange] = useState(null);
  const shareHover = (cellId) => {
    if (hoveredRef.current === cellId) return;
    hoveredRef.current = cellId;
    dispatch(singleCellActions.updateHover(cellId));
  };
  const clearHover = () => {
    setHover(null);
    setHoverRange(null);
    shareHover(null);
  };
  const hoverCell = (row, extra, event, compact = false) => {
    if (row == null || row < 0) return clearHover();
    shareHover(order[row]);
    const cell = cellById.get(order[row]);
    const holder = canvasHolder.current?.getBoundingClientRect();
    const left = event.clientX - (holder?.left || 0) + 14;
    setHover({
      left: Math.min(left, (holder?.width || left) - 260),
      top: event.clientY - (holder?.top || 0) + 14,
      lines: [
        [t("components.single-cell.tooltip.cell"), cellLabels.full(order[row])],
        ...(cell?.clone_id != null ? [[t("components.single-cell.tooltip.clone"), cell.clone_id]] : []),
        ...(compact ? [] : annotationFields.filter((f) => cell?.[f] != null).map((f) => [f, cell[f]])),
        ...(showSignature && !compact ? signatureTooltip(signatureFits.get(order[row]), signatureUnavailable) : []),
        ...(showExpression && !compact
          ? [[
              expression.gene,
              expression.values[order[row]] == null
                ? t("components.single-cell.tooltip.no-rna")
                : expression.values[order[row]],
            ]]
          : []),
        ...(showPloidy && !compact ? ploidyTooltipLines(cell, modalPl) : []),
        ...(showTmb && !compact ? tmbTooltipLines(tmbMap.get(order[row])) : []),
        ...(extra || []),
      ],
    });
  };

  const downloadPng = () => {
    const holder = canvasHolder.current;
    if (!holder) return;
    const base = holder.getBoundingClientRect();
    const out = document.createElement("canvas");
    out.width = Math.ceil(base.width * pixelRatio);
    out.height = Math.ceil(height * pixelRatio);
    const ctx = out.getContext("2d");
    ctx.scale(pixelRatio, pixelRatio);
    ctx.fillStyle = currentPlotTheme().panel;
    ctx.fillRect(0, 0, base.width, height);
    holder.querySelectorAll("canvas").forEach((c) => {
      const r = c.getBoundingClientRect();
      ctx.drawImage(c, r.left - base.left, r.top - base.top, r.width, r.height);
    });
    const link = document.createElement("a");
    link.download = `${sc.patient?.caseReportId || "patient"}_${heatmapType}_heatmap.png`;
    link.href = out.toDataURL("image/png");
    link.click();
  };

  const typeOptions = [
    { value: "cn", label: t("components.single-cell.heatmap.cn"), disabled: cn.status !== "ok" },
    { value: "snv", label: t("components.single-cell.heatmap.snv"), disabled: !snvReady },
    {
      value: "junctions",
      label: t("components.single-cell.heatmap.junctions"),
      disabled: junctions.status !== "ok",
    },
    { value: "drivers", label: t("components.single-cell.heatmap.drivers"), disabled: !driverLayer.entries.length },
  ];
  const showSnvControls = snvReady && (heatmapType === "snv" || showSide);

  const alerts = [];
  if (tree.error) {
    alerts.push({ key: "tree", message: t("components.single-cell.errors.tree"), description: tree.error.message });
  }
  [["cn", cn], ["snv", snv], ["junctions", junctions], ["allelic", allelic]].forEach(([key, s]) => {
    if (s.status === "error") {
      alerts.push({ key, message: t(`components.single-cell.errors.${key}`), description: s.error?.message });
    }
  });
  const missingSplit =
    heatmapType === "cn" && cnSource.status === "ok"
      ? splitMissingGenomes(cnSource.data.rows, cnSource.data.cells, (id) => cellById.get(id)?.clone_id)
      : { normal: 0, other: 0 };
  const missingGenomes = missingSplit.other;
  const missingNormals = missingSplit.normal;

  // a drawn tree other than tree.nwk (trees/index.json default or ?treebl=) is named by its index entry
  const drawnEntry = drawnTreeEntry(sc.altTrees?.data, sc.treeVariant);
  const treeNote =
    tree.status === "ok"
      ? drawnEntry && tree.method === "file"
        ? drawnEntry.label || drawnEntry.name
        : tree.method === "file" && (Array.isArray(sc.altTrees?.data) ? sc.altTrees.data : []).find((x) => x?.name === "gos")?.short_label // tree.nwk named by its index entry (e.g. "SNV tree")
          || t(`components.single-cell.tree.${tree.method === "file" && cohortCard ? "grouping" : tree.method}`)
      : tree.method === "picker" ? t("components.single-cell.tree.picker") : tree.method === "groups" ? t("components.single-cell.tree.groups") : t("components.single-cell.tree.none");
  const altIndex = useSelector((s) => s.SingleCell.altTrees?.data);
  const treeQuality = drawnEntry && tree.method === "file" ? drawnEntry.note || null : treeQualityNote(altIndex); // e.g. "weak: relaxed site set, 356 sites" (trees/index.json note)
  const lengthVariants = useMemo(() => treeVariants(altIndex), [altIndex]); // branch-length versions of the drawn tree (trees/index.json topology_of) and drawable trees
  const otherTopologies = hasOtherTopologies(altIndex);
  const notInTree = tree.status === "ok" && tree.method === "file" && sc.treeVariant && sc.treeVariant !== "gos" ? (tree.data?.unplaced || []).length : 0;

  const ticks = useMemo(
    () => (heatmapType === "cn" && chromoBins ? genomicTicks(chromoBins, domainExtents(domains, heatWidth, DOMAIN_GAP)) : []),
    [heatmapType, chromoBins, domains, heatWidth]
  );
  const ampLabelRow = ampZoom && (heatmapType === "cn" || heatmapType === "junctions") ? 30 : 0;
  const axisHeight = (ticks.length ? AXIS_HEIGHT + TICK_HEIGHT : AXIS_HEIGHT) + ampLabelRow;

  const isolating = Boolean(layout.snvIsolate) && snvReady && heatmapType === "snv";
  const isolateRows = useMemo(() => (isolating ? carrierRows(snv.data, snvColumns, snvRows) : null), [isolating, snv, snvColumns, snvRows]);
  const isolateBranches = useMemo(() => (isolating && snvsByBranch ? { branches: snvsByBranch.size, sites: [...snvsByBranch.values()].reduce((n, v) => n + v.length, 0) } : null), [isolating, snvsByBranch]);
  const setIsolate = (on) => {
    const patch = { snvIsolate: on };
    if (on && canShowBranchSnvs) patch.branchSnvs = true; // counts of the isolated sites on the tree branches
    dispatch(singleCellActions.updateLayout(patch));
    if (on && snvOrder !== "tree" && hasTree) dispatch(singleCellActions.updateSnvOrder("tree")); // columns grouped by best clade
  };
  const isolateSelected = () => {
    dispatch(singleCellActions.updateLayout({ snvSelectedOnly: true }));
    setIsolate(true);
  };
  const paintSelectedOnTree = () => {
    if (!canShowBranchSnvs) return;
    dispatch(singleCellActions.updateLayout({ branchSnvs: true, snvPaintSelected: !layout.snvPaintSelected }));
  };
  // signature of an SNV driver (context-only posterior from the shown fit), for the header tooltip and the drawer
  const driverSigText = (entry) => {
    if (!entry || entry.cls !== "snv") return null;
    if (entry.snvColumn == null || !snvAnnot?.sigText) return "not available (site is not in the SNV matrix, or no signature fit)";
    return snvAnnot.sigText(entry.snvColumn);
  };
  const driverHeaderShown = Boolean((heatmapType === "drivers" ? active : driverMatrix && showCnDrivers) && driverViewNow);
  const sideProps = {
    highlightRows: isolateRows && isolateRows.size < 0.5 * nRows ? isolateRows : null, // outlines only when carriers are a minority
    snv: snv.data,
    rows: snvRows,
    nRows,
    columnOrder: snvColumns,
    binKeys: snvBinKeys,
    metric: snvMetric,
    max: snvMax,
    height,
    pixelRatio,
    axisHeight: axisHeight,
    wheelNeedsModifier: Boolean(zoomedByCmd),
    onRowClick: handleRowClick,
    // a site: drawer with its annotation and every cell's reads, IGV for several cells
    onSiteClick: (row, c) => setSiteDrawer({ c, row }),
    // SNV matrix hover: cell + clone + the short site lines; Shift while hovering adds the per-cell annotation, signature and ploidy lines
    onHover: (row, lines, event) => hoverCell(row, lines, event, !event?.shiftKey),
    onLeave: clearHover,
    rowClone: order.map((id) => cellById.get(id)?.clone_id ?? null),
  };

  const selectionBar = (
    <>
        {selectedCellIds.length > 0 && (
          <Space wrap size={[8, 4]} className="sc-group-bar">
            <Text strong>{t("components.single-cell.groups.selected", { count: selectedCellIds.length })}</Text>
            <Button size="small" onClick={() => setTreeGroup("A")}>
              {t("components.single-cell.groups.set", { side: "A" })}
            </Button>
            <Button size="small" onClick={() => setTreeGroup("B")}>
              {t("components.single-cell.groups.set", { side: "B" })}
            </Button>
            <Button size="small" onClick={() => setTreeGroup("B", true)}>
              {t("components.single-cell.groups.rest")}
            </Button>
            {(scaGroups.A || scaGroups.B) && (
              <Text type="secondary">
                {["A", "B"]
                  .filter((s) => scaGroups[s])
                  .map((s) => `${s}: ${scaGroups[s].label} (${scaGroups[s].nCells})`)
                  .join(" · ")}
              </Text>
            )}
            {sc.rna.status === "ok" && scaGroups.A && scaGroups.B && (
              <Button size="small" type="link" onClick={() => dispatch(settingsActions.updateTab("8"))}>
                {t("components.single-cell.groups.compare")}
              </Button>
            )}
            <SelectionExport />
            <Button size="small" type="text" onClick={() => dispatch(singleCellActions.updateSelection([]))}>
              {t("components.single-cell.selection.clear")}
            </Button>
          </Space>
        )}
    </>
  );
  const toolbarNode = (
        <div className="sc-toolbar">
          <div className="sc-toolbar-row">
            <Text strong className="sc-toolbar-row-label">{t("components.single-cell.toolbar.row-view")}</Text>
            <Space wrap size={[12, 6]}>

          <Segmented
            size="small"
            options={typeOptions}
            value={heatmapType}
            onChange={(value) => dispatch(singleCellActions.updateHeatmapType(value))}
          />
          {heatmapType === "cn" && (
            <Space size={4}>
              <Text type="secondary">{t("components.single-cell.toolbar.copy-number")}</Text>
              <Select
                size="small"
                style={{ width: 110 }}
                value={cnMode}
                loading={cnMode !== "total" && allelic.status === "loading"}
                onChange={(value) => dispatch(singleCellActions.updateCnMode(value))}
                options={["total", "major", "minor"].map((value) => ({
                  value,
                  label: t(`components.single-cell.cn-mode.${value}`),
                }))}
              />
              {(scDefaults?.cnHighRamp === true || hmNorm === "ploidy") && (
              <Tooltip title="Colour each row by log2(CN / ψ), ψ = that row's ploidy (JaBbA), on a diverging scale: white = the row's ploidy, blue below, red above (major / minor: CN / (ψ/2)). Rows without a ploidy stay in raw CN, marked magenta in the first strip. Link: hmnorm=ploidy">
                <Checkbox
                  checked={hmNorm === "ploidy"}
                  onChange={(e) => dispatch(singleCellActions.updateLayout({ hmNorm: e.target.checked ? "ploidy" : null }))}
                  data-testid="hm-norm-ploidy"
                >
                  CN / ploidy
                </Checkbox>
              </Tooltip>
              )}
            </Space>
          )}
          {heatmapType === "junctions" && junctions.status === "ok" && (
            <Space size={4} wrap>
              <Text type="secondary">Junctions</Text>
              <Select
                size="small"
                style={{ width: 330 }}
                data-junction-filter
                value={jFilter.mode === "walk" ? `walk:${jFilter.walkId}` : jFilter.mode}
                onChange={(v) => {
                  const mode = v.startsWith("walk:") ? { mode: "walk", walkId: v.slice(5) } : { mode: v, walkId: null };
                  dispatch(singleCellActions.updateLayout({ junctionFilter: mode }));
                }}
                options={[
                  { value: "all", label: "All junctions" },
                  { value: "view", label: "Touching the viewport (either breakend)" },
                  ...(jWalkOptions.length ? [{ label: "Junctions of an ecDNA / amplicon walk", options: jWalkOptions.map((w) => ({ value: `walk:${w.id}`, label: walkName(w) })) }] : []),
                ]}
              />
              <Text type="secondary">{`${nJunctions} of ${junctions.data.junctions.length}`}</Text>
              <Segmented
                size="small"
                value={jSort}
                onChange={(v) => dispatch(singleCellActions.updateLayout({ junctionSort: v }))}
                options={[{ value: "pos", label: "By position" }, { value: "carriers", label: "By carriers" }]}
              />
            </Space>
          )}
          <Space size={4}>
            <Tooltip title="Annotation tracks are columns beside the heatmap; this changes their width. Row height controls cell rows separately."><Text type="secondary">Annotation track width</Text></Tooltip>
            <Select
              size="small"
              style={{ width: 80 }}
              aria-label="Annotation track width"
              value={ANNOTATION_COLUMN}
              onChange={(value) => dispatch(singleCellActions.updateLayout({ stripWidth: value }))}
              options={ANNOTATION_WIDTHS.map((value) => ({ value, label: `${value} px` }))}
            />
          </Space>
          <Space size={4}>
            <Text type="secondary">{t("components.single-cell.toolbar.row-height")}</Text>
            <Select
              size="small"
              style={{ width: 90 }}
              value={layout.rowHeight}
              onChange={(value) => dispatch(singleCellActions.updateLayout({ rowHeight: value, heatmapHeight: null }))}
              options={ROW_HEIGHTS.map((value) => ({
                value,
                label: value === "auto" ? t("components.single-cell.toolbar.fit") : `${value} px`,
              }))}
            />
          </Space>
          {(
            <Space size={4}>
              <Text type="secondary">{t("components.single-cell.toolbar.annotate")}</Text>
              <Select
                size="small"
                mode="multiple"
                allowClear
                maxTagCount="responsive"
                style={{ minWidth: 150, maxWidth: 320 }}
                value={annotationFields}
                onChange={(value) => dispatch(singleCellActions.updateLayout({ annotationFieldsTouched: true, annotationFields: value.filter((f) => f !== SIGNATURE_FIELD), signatureTrack: value.includes(SIGNATURE_FIELD) }))}
                options={[...annotationOptions.map((f) => ({ value: f, label: fieldLabel(f) })), { value: SIGNATURE_FIELD, label: signatureLabel }]}
              />
            </Space>
          )}
          {showSignature && <Space size={4}>
            <Tooltip title="Clone fits are fitted per clone, not per cell; cells without a clone fit use the subclonal fit. A per-cell fit uses that cell's full root-to-tip mutation set and requires at least 100 mutations."><Text type="secondary">Signature track</Text></Tooltip>
            <Select size="small" aria-label="Signature track rendering" style={{ width: 165 }} value={signatureMode}
              onChange={(cellSignatureMode) => dispatch(singleCellActions.updateLayout({ cellSignatureMode }))}
              options={[{ value: "dominant", label: "Dominant (clone fit)" }, { value: "stacked", label: "Stacked (clone fit)" }, ...(cellSignatureSource ? [{ value: "cell", label: "Per-cell fit" }] : [])]} />
          </Space>}
          <PinGenesControl />
          {/* brief 95: "Hide QC-fail cells" moved to the card's toggle row (GroupViewBar) */}
          {cloneNames.length > 1 && (
            <Space size={4}>
              <Text type="secondary">{t("components.single-cell.toolbar.hide")}</Text>
              <Select
                size="small"
                mode="multiple"
                allowClear
                maxTagCount="responsive"
                style={{ minWidth: 160, maxWidth: 320 }}
                placeholder={t("components.single-cell.toolbar.hide-placeholder")}
                value={layout.hiddenClones || []}
                onChange={(value) => dispatch(singleCellActions.updateLayout({ hiddenClones: value }))}
                options={cloneNames.map((c) => ({ value: c, label: c }))}
              />
              <Text type="secondary">Select</Text>
              <Select
                size="small"
                mode="multiple"
                allowClear
                maxTagCount="responsive"
                aria-label="Select clones to show"
                style={{ minWidth: 160, maxWidth: 320 }}
                placeholder="Show only..."
                value={layout.selectedClones || []}
                onChange={(value) => dispatch(singleCellActions.updateLayout({ selectedClones: value }))}
                options={cloneNames.map((c) => ({ value: c, label: c }))}
              />
              {((layout.selectedClones || []).length > 0 || (layout.hiddenClones || []).length > 0) && (
                <Button size="small" onClick={() => dispatch(singleCellActions.updateLayout({ selectedClones: [], hiddenClones: [] }))}>Reset clones</Button>
              )}
            </Space>
          )}
          {!hasTree && (picker || hasGroups || layout.rowLabels != null) && (
            <Checkbox checked={showRowLabels} onChange={(e) => dispatch(singleCellActions.updateLayout({ rowLabels: e.target.checked }))} data-testid="row-labels-toggle">
              <Tooltip title="Row names left of the strips (name · ploidy ψ); rows shorter than 7 px show their group instead">Row labels</Tooltip>
            </Checkbox>
          )}
          {hasPloidy && (
            <Checkbox
              checked={Boolean(layout.ploidyBars)}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ ploidyBars: e.target.checked }))}
            >
              <Tooltip title={t("components.single-cell.toolbar.ploidy-help")}>
                {t("components.single-cell.toolbar.ploidy")}
              </Tooltip>
            </Checkbox>
          )}
          {hasTmb && (
            <Checkbox
              checked={Boolean(layout.tmbBars)}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ tmbBars: e.target.checked }))}
            >
              <Tooltip title={t("components.single-cell.toolbar.tmb-help")}>
                {t("components.single-cell.toolbar.tmb")}
              </Tooltip>
            </Checkbox>
          )}
          {tree.status === "ok" && tree.method === "file" && lengthVariants.length > 1 && (
            <Space size={4} data-testid="sc-branch-length">
              <Tooltip title={t(otherTopologies ? "components.single-cell.toolbar.tree-choice-help" : "components.single-cell.toolbar.branch-length-help")}>
                <Text type="secondary">{t(otherTopologies ? "components.single-cell.toolbar.tree-choice" : "components.single-cell.toolbar.branch-length")}</Text>
              </Tooltip>
              <Segmented
                size="small"
                value={sc.treeVariant || "gos"}
                onChange={(v) => dispatch(singleCellActions.requestTreeVariant(v))}
                options={lengthVariants.map((v) => ({ value: v.name, label: <Tooltip title={v.note ? `${v.label}. ${v.note}` : v.label}>{variantShortLabel(v, altIndex)}</Tooltip> }))}
              />
              {notInTree > 0 && (
                <Tooltip title={t("components.single-cell.toolbar.not-in-tree-help")}>
                  <Text type="warning" data-testid="sc-not-in-tree">{t("components.single-cell.toolbar.not-in-tree", { count: notInTree })}</Text>
                </Tooltip>
              )}
              {!drawnSameTopology && snvReady && hasAnchors(snv.data) && <Text type="secondary">{t("components.single-cell.toolbar.branch-snvs-other-tree")}</Text>}
              {sc.treeVariantError && <Text type="warning">{sc.treeVariantError}</Text>}
            </Space>
          )}
          {tree.status === "ok" && (
            <Checkbox
              checked={layout.clipBranches}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ clipBranches: e.target.checked }))}
            >
              <Tooltip title={t("components.single-cell.toolbar.clip-help")}>
                {t("components.single-cell.toolbar.clip")}
              </Tooltip>
            </Checkbox>
          )}
          {geneList.length > 0 && sc.rna.status === "ok" && (
            <Checkbox
              checked={Boolean(layout.showGenePanel)}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ showGenePanel: e.target.checked }))}
            >
              {t("components.single-cell.toolbar.genes-beside", { count: geneList.length })}
            </Checkbox>
          )}
          {heatmapType === "cn" && driverLayer.entries.length > 0 && (
            <Tooltip title="Show the Drivers layer as a block of driver columns to the right of the copy-number heatmap (same cells, same filters and picker)">
              <Checkbox
                checked={Boolean(layout.cnDrivers)}
                onChange={(e) => dispatch(singleCellActions.updateLayout({ cnDrivers: e.target.checked }))}
              >
                Show drivers
              </Checkbox>
            </Tooltip>
          )}
          {snvReady && heatmapType !== "snv" && heatmapType !== "drivers" && (
            <Checkbox
              checked={sidePanel}
              onChange={(e) => dispatch(singleCellActions.updateSidePanel(e.target.checked))}
            >
              {t("components.single-cell.toolbar.side-panel")}
            </Checkbox>
          )}
            </Space>
          </div>
          {cfDoc && hasTree && (
            <CladeFinalControls
              doc={cfDoc}
              settings={cf}
              advancedOpen={Boolean(layout.cfAdvancedOpen)}
              nShown={cfOverlayRects.length}
              onChange={(patch) => dispatch(singleCellActions.updateLayout(patch))}
              onPick={pickClade}
              isolate={Boolean(layout.isolateCells && layout.isolateCells.patient === sc.patient?.caseReportId && layout.isolateCells.cells?.length)}
              onIsolate={() => dispatch(singleCellActions.updateLayout({ isolateCells: { patient: sc.patient?.caseReportId, cells: [...selectedCellIds] } }))}
              onShowAll={() => dispatch(singleCellActions.updateLayout({ isolateCells: null }))}
              selectedCount={selectedCellIds.length}
              treeIsPaper={!cfDoc.tree?.name || sc.treeVariant === cfDoc.tree.name}
              onDrawPaper={() => dispatch(singleCellActions.requestTreeVariant(cfDoc.tree?.name))}
            />
          )}
          {(heatmapType === "drivers" || showCnDrivers) && (
            <div className="sc-toolbar-row">
              <Text strong className="sc-toolbar-row-label">Drivers</Text>
              <DriverWidthControl
                view={driverViewNow}
                colPx={layout.driverColPx}
                onColPx={(v) => dispatch(singleCellActions.updateLayout({ driverColPx: v, ...(showCnDrivers ? fractionsToLayout(null) : {}) }))}
                onZoom={(factor) => driverZoomAt(0.5, factor)}
                onResetZoom={() => setDriverRange(null)}
              />
              <DriverControls
                driverLayer={driverLayer}
                snvView={layout.driverSnvView === "call" ? "call" : "vaf"}
                onSnvView={(value) => dispatch(singleCellActions.updateLayout({ driverSnvView: value }))}
                canBranches={hasTree}
                branches={Boolean(layout.driverBranches)}
                onBranches={(value) => dispatch(singleCellActions.updateLayout({ driverBranches: value }))}
              />
            </div>
          )}
          {(showSnvControls || canShowBranchSnvs || canShowClades) && (
            <div className="sc-toolbar-row">
              <Text strong className="sc-toolbar-row-label">{t("components.single-cell.toolbar.row-snvs")}</Text>
              <Space wrap size={[12, 6]}>
          {canShowClades && (
            <Checkbox
              checked={Boolean(layout.cladeOverlay)}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ cladeOverlay: e.target.checked }))}
            >
              <Tooltip title="Ring the clades called by gos_sc_clades.R and label each with its private-SNV count (clades.json).">
                Called clades ({patientClades.data.clades.length})
              </Tooltip>
            </Checkbox>
          )}
          {canShowBranchSnvs && (
            <Checkbox
              checked={Boolean(layout.branchSnvs)}
              onChange={(e) => dispatch(singleCellActions.updateLayout({ branchSnvs: e.target.checked }))}
            >
              <Tooltip title={t("components.single-cell.branch.toggle-help")}>
                {t("components.single-cell.branch.toggle")}
              </Tooltip>
            </Checkbox>
          )}
                {showSnvControls && (<>
              <Text type="secondary">{t("components.single-cell.toolbar.metric")}</Text>
              <Select
                size="small"
                style={{ width: 120 }}
                value={snvMetric}
                onChange={(value) => dispatch(singleCellActions.updateSnvMetric(value))}
                options={["vaf", "alt", "depth", ...(snv.data?.gt || snv.data?.pl ? ["gt"] : [])].map((value) => ({
                  value,
                  label: t(`components.single-cell.metric.${value}`),
                }))}
              />
              <Text type="secondary">{t("components.single-cell.toolbar.order")}</Text>
              <Select
                size="small"
                style={{ width: 150 }}
                value={snvOrder}
                onChange={(value) => dispatch(singleCellActions.updateSnvOrder(value))}
                options={["tree", "genomic", "prevalence", "catalog"].map((value) => ({
                  value,
                  label: t(`components.single-cell.snv.order-${value}`),
                  disabled: value === "tree" && !hasTree,
                }))}
              />
              {hasCategories && (
                <>
                  <Text type="secondary">{t("components.single-cell.snv.sites")}</Text>
                  <Select
                    size="small"
                    mode="multiple"
                    allowClear
                    maxTagCount="responsive"
                    style={{ minWidth: 200 }}
                    placeholder={t("components.single-cell.snv.all-sites")}
                    value={snvCategories || []}
                    onChange={(value) => setSnvCategories(value.length ? value : null)}
                    options={SNV_CATEGORIES.filter((c) => categoryCounts[c.key]).map((c) => ({
                      value: c.key,
                      label: (
                        <span>
                          <span className="sc-swatch" style={{ background: c.color }} />
                          {snvCategoryLabel(c.key, t, sc.snv?.data?.categoryLabels)} ({categoryCounts[c.key]})
                        </span>
                      ),
                    }))}
                  />
                  <Checkbox checked={cellphyOnly} onChange={(e) => setCellphyOnly(e.target.checked)}>
                    {t("components.single-cell.snv.cellphy-only")}
                  </Checkbox>
                  {snvSiteIds?.length > 0 && (
                    <Tag closable color="blue" onClose={() => dispatch(singleCellActions.updateLayout({ snvSiteIds: null }))}>
                      {t("components.single-cell.events.filter-tag", { count: snvSiteIds.length })}
                    </Tag>
                  )}
                  {hasCladeScores(snv.data) && (
                    <Tooltip title={t("components.single-cell.snv.clade-score-help")}>
                      <Select
                        size="small"
                        style={{ width: 150 }}
                        value={snvMinCladeScore || 0}
                        onChange={(value) => dispatch(singleCellActions.updateLayout({ snvMinCladeScore: value || null }))}
                        options={[0, 0.5, 0.7, 0.8, 0.9].map((value) => ({
                          value,
                          label: value ? t("components.single-cell.snv.clade-score-min", { value }) : t("components.single-cell.snv.clade-score-any"),
                        }))}
                      />
                    </Tooltip>
                  )}
                  {nAmplified > 0 && (
                    <Tooltip title={t("components.single-cell.snv.amplified-help")}>
                      <Checkbox checked={amplifiedOnly} onChange={(e) => dispatch(singleCellActions.updateLayout({ snvAmplifiedOnly: e.target.checked }))}>
                        {t("components.single-cell.snv.amplified-only", { count: nAmplified })}
                      </Checkbox>
                    </Tooltip>
                  )}
                  {nDrivers > 0 && (
                    <Checkbox checked={driversOnly} onChange={(e) => setDriversOnly(e.target.checked)}>
                      {t("components.single-cell.snv.drivers-only", { count: nDrivers })}
                    </Checkbox>
                  )}
                  <Tooltip title={cnMappedInfo.text}>
                    <Checkbox
                      checked={cnMappedOn}
                      disabled={cnMappedInfo.disabled && !cnMappedOn}
                      onChange={(e) => dispatch(singleCellActions.updateLayout({ snvCnMapped: e.target.checked }))}
                      data-testid="snv-cn-mapped-toggle"
                    >
                      {t("components.single-cell.snv.cn-mapped", { count: cnMappedInfo.label ?? "" })}
                    </Checkbox>
                  </Tooltip>
                  <div style={{ width: "100%" }}>
                    <SnvTrackControls annot={snvAnnot} nShown={snvColumns.length} onIsolate={setIsolate} fitBusy={snvFitBusy} />
                  </div>
                  <div style={{ width: "100%" }}>
                    <SnvSelectionBar snv={snv.data} annot={snvAnnot} patient={sc.patient?.caseReportId || ""} onIsolate={isolateSelected} onPaint={canShowBranchSnvs ? paintSelectedOnTree : null} painted={showBranchSnvs && paintSelected} />
                  </div>
                </>
              )}
            </>)}
              </Space>
            </div>
          )}
        </div>
  );

  const normalTitle = (
          <Space wrap>
            <ApartmentOutlined />
            <span>{t("components.single-cell.heatmap.title")}</span><Provenance id={heatmapType === "snv" ? "snvHeatmap" : heatmapType === "junctions" ? "junctionHeatmap" : heatmapType === "drivers" ? "driversHeatmap" : "cnHeatmap"} />
            <Text type="secondary">
              {t("components.single-cell.heatmap.cell-count", { count: nRows })}
            </Text>
            <Text type="secondary" className="sc-hint">
              · <Provenance id="phylogeny">{treeNote}{treeQuality && (() => { const d = treeNoteDisplay(treeQuality); return <Tooltip title={d.tooltip}><Tag color={d.weak ? "warning" : "default"} style={{ marginLeft: 6 }}>{d.tag}</Tag></Tooltip>; })()}</Provenance>
            </Text>
            {missingNormals > 0 && (
              <span className="sc-note">
                <InfoCircleOutlined />
                {t("components.single-cell.heatmap.normal-no-graph", { count: missingNormals })}
              </span>
            )}
            {missingGenomes > 0 && (
              <span className="sc-note">
                <InfoCircleOutlined />
                {t(
                  cnMode === "total"
                    ? "components.single-cell.heatmap.missing-genomes"
                    : "components.single-cell.heatmap.missing-allelic",
                  { count: missingGenomes }
                )}
              </span>
            )}
          </Space>
  );
  const actionButtons = (
    <>
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-in")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomIn />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(0.5) : junctionWheel({ x: heatWidth / 2, deltaY: -500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-out")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomOut />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(2) : junctionWheel({ x: heatWidth / 2, deltaY: 500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.whole-genome")}>
                <Button
                  size="small"
                  icon={<ColumnWidthOutlined />}
                  onClick={() =>
                    heatmapType === "cn"
                      ? defaultDomain && dispatch(settingsActions.updateDomains([defaultDomain]))
                      : setJRange(null)
                  }
                />
              </Tooltip>
            )}
            <PaletteEditor />
            <Tooltip title={t("components.single-cell.heatmap.download")}>
              <Button size="small" icon={<AiOutlineDownload />} onClick={downloadPng} />
            </Tooltip>
    </>
  );
  const normalExtra = (
    <Space wrap>
      <Tooltip title="Focus: fill the whole window with the phylogeny and heatmap (key f; Esc to leave)">
        <Button size="small" icon={<ExpandOutlined />} onClick={() => setFocus(true)} data-focus-button>
          Focus
        </Button>
      </Tooltip>
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-in")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomIn />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(0.5) : junctionWheel({ x: heatWidth / 2, deltaY: -500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-out")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomOut />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(2) : junctionWheel({ x: heatWidth / 2, deltaY: 500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && ampPicker}
            {(heatmapType === "cn" || heatmapType === "junctions") && ampQuick}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={ampRegions.domains.length ? `Zoom to the ${ampRegions.domains.length} amplicon region${ampRegions.domains.length > 1 ? "s" : ""} of this report (${ampRegions.regions.map((r) => r.label).join("; ")}), side by side. Copy-number and junction views follow; the SNV columns and the drivers view are unaffected.` : `Zoom to amplicons: not available (${ampRegions.reason})`}>
                <Button size="small" type={ampZoom ? "primary" : "default"} disabled={!ampRegions.domains.length} onClick={toggleAmpZoom} data-amp-zoom>
                  Zoom to amplicons
                </Button>
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.whole-genome")}>
                <Button
                  size="small"
                  icon={<ColumnWidthOutlined />}
                  onClick={() =>
                    heatmapType === "cn"
                      ? defaultDomain && dispatch(settingsActions.updateDomains([defaultDomain]))
                      : setJRange(null)
                  }
                />
              </Tooltip>
            )}
            <PaletteEditor />
            <Tooltip title={t("components.single-cell.heatmap.download")}>
              <Button size="small" icon={<AiOutlineDownload />} onClick={downloadPng} />
            </Tooltip>
    </Space>
  );
  const focusExtra = (
    <Space size={6}>
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-in")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomIn />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(0.5) : junctionWheel({ x: heatWidth / 2, deltaY: -500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.zoom-out")}>
                <Button
                  size="small"
                  icon={<AiOutlineZoomOut />}
                  onClick={() =>
                    heatmapType === "cn" ? zoomAll(2) : junctionWheel({ x: heatWidth / 2, deltaY: 500, deltaMode: 0 })
                  }
                />
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && ampPicker}
            {(heatmapType === "cn" || heatmapType === "junctions") && ampQuick}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={ampRegions.domains.length ? `Zoom to the ${ampRegions.domains.length} amplicon region${ampRegions.domains.length > 1 ? "s" : ""} of this report (${ampRegions.regions.map((r) => r.label).join("; ")}), side by side. Copy-number and junction views follow; the SNV columns and the drivers view are unaffected.` : `Zoom to amplicons: not available (${ampRegions.reason})`}>
                <Button size="small" type={ampZoom ? "primary" : "default"} disabled={!ampRegions.domains.length} onClick={toggleAmpZoom} data-amp-zoom>
                  Zoom to amplicons
                </Button>
              </Tooltip>
            )}
            {(heatmapType === "cn" || heatmapType === "junctions") && (
              <Tooltip title={t("components.single-cell.heatmap.whole-genome")}>
                <Button
                  size="small"
                  icon={<ColumnWidthOutlined />}
                  onClick={() =>
                    heatmapType === "cn"
                      ? defaultDomain && dispatch(settingsActions.updateDomains([defaultDomain]))
                      : setJRange(null)
                  }
                />
              </Tooltip>
            )}
            <PaletteEditor />
            <Tooltip title={t("components.single-cell.heatmap.download")}>
              <Button size="small" icon={<AiOutlineDownload />} onClick={downloadPng} />
            </Tooltip>
      <Tooltip title={browserFullscreen ? "Leave browser full screen" : "Browser full screen (hides the browser bars)"}>
        <Button size="small" icon={browserFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />} onClick={toggleBrowserFullscreen} data-browser-fullscreen />
      </Tooltip>
      <Tooltip title="Leave focus mode (Esc or f)">
        <Button size="small" icon={<CloseOutlined />} onClick={() => setFocus(false)} data-focus-exit>
          Exit
        </Button>
      </Tooltip>
    </Space>
  );
  const focusTitle = (
    <Space size={[10, 4]} wrap className="sc-focus-head">
      <ApartmentOutlined />
      <Text strong>{sc.patient?.caseReportId}</Text>
      <Text type="secondary">{t("components.single-cell.heatmap.cell-count", { count: nRows })}</Text>
      <Segmented size="small" options={typeOptions} value={heatmapType} onChange={(value) => dispatch(singleCellActions.updateHeatmapType(value))} />
      {heatmapType === "cn" && (
        <Select
          size="small"
          style={{ width: 100 }}
          value={cnMode}
          loading={cnMode !== "total" && allelic.status === "loading"}
          onChange={(value) => dispatch(singleCellActions.updateCnMode(value))}
          options={["total", "major", "minor"].map((value) => ({ value, label: t(`components.single-cell.cn-mode.${value}`) }))}
        />
      )}
      {heatmapType === "snv" && showSnvControls && (
        <Select
          size="small"
          style={{ width: 110 }}
          value={snvMetric}
          onChange={(value) => dispatch(singleCellActions.updateSnvMetric(value))}
          options={["vaf", "alt", "depth", ...(snv.data?.gt || snv.data?.pl ? ["gt"] : [])].map((value) => ({ value, label: t(`components.single-cell.metric.${value}`) }))}
        />
      )}
      {heatmapType === "drivers" && (
        <DriverControls
          compact
          driverLayer={driverLayer}
          snvView={layout.driverSnvView === "call" ? "call" : "vaf"}
          onSnvView={(value) => dispatch(singleCellActions.updateLayout({ driverSnvView: value }))}
          canBranches={hasTree}
          branches={Boolean(layout.driverBranches)}
          onBranches={(value) => dispatch(singleCellActions.updateLayout({ driverBranches: value }))}
        />
      )}
      <Tooltip title="Row height: Fit fills the window; or a fixed pixel height per cell">
        <Select
          size="small"
          style={{ width: 82 }}
          value={layout.rowHeight}
          onChange={(value) => dispatch(singleCellActions.updateLayout({ rowHeight: value, heatmapHeight: null }))}
          options={ROW_HEIGHTS.map((value) => ({ value, label: value === "auto" ? t("components.single-cell.toolbar.fit") : `${value} px` }))}
        />
      </Tooltip>
      <Popover
        trigger="click"
        placement="bottomLeft"
        destroyTooltipOnHide={false}
        getPopupContainer={(node) => node.closest(".sc-focus-card") || document.body}
        content={<div className="sc-focus-more-body"><SavedGroupsBar />{toolbarNode}</div>}
      >
        <Button size="small" icon={<SettingOutlined />} data-focus-more>More controls</Button>
      </Popover>
    </Space>
  );

  return (
    <Wrapper>
      <Card
        size="small"
        className={focus ? "sc-focus-card" : undefined}
        title={focus ? focusTitle : normalTitle}
        extra={focus ? focusExtra : normalExtra}
      >
        <div ref={focusBody} className={focus ? "sc-focus-body" : undefined}>
        <div ref={focusInner}>
        <div className={heatmapType === "snv" || focus || !layout.keepToolbar ? undefined : "sc-toolbar-sticky"}>
          {!focus && <SavedGroupsBar />}
          {selectionBar}
          {!focus && toolbarNode}
        </div>
        {alerts.map((a) => (
          <Alert key={a.key} type="warning" showIcon className="sc-alert" message={a.message} description={a.description} />
        ))}
        <div ref={containerRef} className="sc-heatmap-container">
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            {hasTree && cfModel && (
              <>
                <StripLabels
                  left={leftPad + treeWidth + HANDLE_WIDTH}
                  columnWidth={ICICLE_COL}
                  labels={Array.from({ length: cfModel.levels }, (_, i) => `L${i + 1}`)}
                />
                {cf.lineages && cfModel.lineages.length > 0 && (
                  <StripLabels
                    left={ICICLE_GAP}
                    columnWidth={LINEAGE_COL}
                    labels={cfModel.lineages.map((l) => `${l.name.replace(`${cfDoc.patient} `, "")}${l.monophyletic === false ? " *" : ""}`)}
                  />
                )}
              </>
            )}
            <StripLabels
              left={hasTree && cfModel ? GAP : leftPad + treeBlock + labelBlock}
              columnWidth={ANNOTATION_COLUMN}
              labels={[
                t("components.single-cell.heatmap.strip-selected"),
                t("components.single-cell.heatmap.strip-clone"),
                ...annotationFields.map((f) => f === SIGNATURE_FIELD ? signatureLabel : fieldLabel(f)),
                ...(showExpression ? [expression.gene] : []),
                ...(showPloidy ? [t("components.single-cell.heatmap.strip-ploidy"), "", ""] : []),
                ...(showTmb ? [t("components.single-cell.heatmap.strip-tmb"), "", ""] : []),
              ]}
            />
            {driverHeaderShown && (
              // the canvas row: strips, GAP, drag handle, GAP, then the heatmap (beside CN: after the CN heatmap and a GAP)
              <div style={{ marginLeft: STRIP_HANDLE + 2 * GAP + (showCnDrivers ? heatWidth + GAP : 0), width: driverViewNow.width, flex: "none" }}>
                <DriverColumnHeader
                  sigText={driverSigText}
                  fits={driverLayer.fits}
                  entries={driverVisible}
                  width={driverViewNow.width}
                  pixelRatio={pixelRatio}
                  hoverKey={driverHover}
                  openKey={sc.driverDrawer}
                  onOpen={(key) => dispatch(singleCellActions.updateDriverDrawer(key))}
                />
              </div>
            )}
            {heatmapType === "junctions" && active && junctions.status === "ok" && (
              <div style={{ marginLeft: STRIP_HANDLE + 2 * GAP, width: heatWidth, flex: "none" }}>
                <JunctionColumnHeader
                  columns={jCols.slice(...(jRange || [0, nJunctions])).map((k) => ({ j: junctions.data.junctions[k], ...jStats[k] }))}
                  width={heatWidth}
                  pixelRatio={pixelRatio}
                  onClick={(d, e) => {
                    const ids = junctionCarrierRows(junctions.data, d.j.index).map((r) => junctions.data.cells[r]);
                    setSelection(ids);
                    if (e.shiftKey && chromoBins) {
                      const pad = Math.max(5e4, Math.abs(d.j.global2 - d.j.global1) * 0.1);
                      const near = (g) => [Math.max(1, g - pad), g + pad];
                      dispatch(settingsActions.updateDomains(d.j.global2 - d.j.global1 > 4 * pad ? [near(d.j.global1), near(d.j.global2)] : [[Math.max(1, d.j.global1 - pad), d.j.global2 + pad]]));
                    }
                  }}
                />
              </div>
            )}
            {showSide && snvTrackProps.tracks.length > 0 && (
              // beside the CN heatmap: after the CN heatmap (and the drivers header, when drawn) and a GAP
              <div
                ref={setBesideHeader}
                style={{
                  marginLeft: driverHeaderShown ? GAP : STRIP_HANDLE + 2 * GAP + heatWidth + GAP,
                  width: sideWidth,
                  flex: "none",
                  paddingBottom: 2,
                }}
              />
            )}
            {heatmapType === "snv" && snvTrackProps.tracks.length > 0 && (
              <div ref={setSnvHeader} style={{ marginLeft: GAP, width: heatWidth, flex: "none", paddingBottom: 2 }} />
            )}
          </div>
          {summaryStrip && (
            <div className="sc-group-summary-strip" data-group-summary-strip style={{ display: "flex", alignItems: "flex-start", marginBottom: 6 }}>
              <div style={{ width: genomeLeft, flex: "none", paddingRight: 6, textAlign: "right", fontSize: 11, lineHeight: `${SUMMARY_ROW_H}px` }}>
                {summaryStrip.rows.map((r) => (
                  <div
                    key={r.id}
                    title={`${r.title} (click: pick the whole group; Ctrl / Shift-click: add)`}
                    data-group-summary-label={r.id}
                    onClick={(event) => handleGroupClick({ row: r.row }, event)}
                    style={{ height: SUMMARY_ROW_H, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", cursor: "pointer" }}
                  >
                    <span style={{ display: "inline-block", width: 8, height: 8, marginRight: 4, background: cloneColors?.[r.clone] || "#999" }} />
                    {r.label}
                  </div>
                ))}
              </div>
              <div style={{ width: heatWidth, overflow: "hidden" }}>
                <HeatmapCanvas
                  style={preview ? { transform: preview, transformOrigin: "0 0" } : undefined}
                  width={active.width ?? heatWidth}
                  height={summaryStrip.rows.length * SUMMARY_ROW_H}
                  nRows={summaryStrip.rows.length}
                  cols={summaryAccess.cols}
                  colorAt={summaryAccess.colorAt}
                  pixelRatio={pixelRatio}
                  separators={active.axis.separators}
                  onClick={({ row, col }, event) => handleRowClick({ row: summaryStrip.rows[row].row, col }, event)}
                  onHover={({ row, col }, event) => hoverCell(summaryStrip.rows[row].row, active.describe(summaryStrip.rows[row].row, col), event)}
                  onLeave={clearHover}
                />
              </div>
            </div>
          )}
          <div ref={canvasHolder} className="sc-heatmap-row" style={{ minHeight: height }} data-group-runs={groupRunsAttr}>
            {leftPad > 0 && <div style={{ width: leftPad - GAP, flex: "none" }} />}
            {hasTree && (
              <PhylogenyCanvas
                layout={treeLayout}
                nRows={nRows}
                width={treeWidth}
                height={height}
                pixelRatio={pixelRatio}
                leafClones={leafClones}
                cloneColors={cloneColors}
                nodeColors={cfNodeColors}
                hideRoot={cohortCard && tree.method === "file"}
                showScaleBar={!(cohortCard && tree.method === "file")}
                selectedLeafRange={selectedLeafRange}
                selectedRows={selectedRows}
                hoverRow={hoverRow}
                onSelectRange={handleTreeSelect}
                branchCounts={branchCounts}
                branchMarks={driverMarks}
                cladeLabels={cladeLabels}
                cladeShading={cfShading}
                onSelectNode={(k) => (snvsByBranch?.has(k) || treeLayout?.nodes[k]?.isLeaf === false) && setBranchNode(k)}
                hoverRange={hoverRange}
                onHoverNode={(node, event) => {
                  if (!node) return clearHover();
                  if (node.isLeaf) {
                    setHoverRange(null);
                    return hoverCell(node.firstLeaf, [], event);
                  }
                  // A clade: highlight all of it, not its first cell.
                  const finalClade = cladeAtNode(cfOverlayRects, node);
                  hoverCell(
                    node.firstLeaf,
                    [
                      [
                        t("components.single-cell.tooltip.clade"),
                        t("components.single-cell.heatmap.cell-count", { count: node.lastLeaf - node.firstLeaf + 1 }),
                      ],
                      ...(finalClade ? cladeTooltip(finalClade.clade) : []),
                    ],
                    event,
                    Boolean(finalClade)
                  );
                  shareHover(null);
                  setHoverRange([node.firstLeaf, node.lastLeaf]);
                  return undefined;
                }}
              />
            )}
            {hasTree && (
              <div
                className="sc-resize-handle"
                style={{ height, width: HANDLE_WIDTH - 2 * GAP, flex: "none" }}
                title={t("components.single-cell.heatmap.resize-tree")}
                onMouseDown={startTreeDrag}
                onDoubleClick={() => dispatch(singleCellActions.updateLayout({ treeWidth: 220 }))}
              />
            )}
            {hasTree && cfModel && (
              <CladeIcicleCanvas
                model={cfModel}
                nRows={nRows}
                height={height}
                pixelRatio={pixelRatio}
                showLineages={cf.lineages}
                selectedId={cf.picked}
                onHover={(h, event) => {
                  if (!h) return clearHover();
                  if (h.kind === "clade") {
                    hoverCell(h.row, cladeTooltip(h.clade), event, true);
                    setHoverRange(rowRange(h.clade.members || []));
                    return undefined;
                  }
                  if (h.kind === "lineage") {
                    hoverCell(h.row, cfLineageLines(h.lineage), event, true);
                    setHoverRange(null);
                    return undefined;
                  }
                  setHoverRange(null);
                  return hoverCell(h.row, null, event);
                }}
                onClick={(h) => {
                  if (h.kind === "clade") pickClade(h.clade.id);
                  else if (h.kind === "lineage") pickClade(`lineage:${h.index}`);
                }}
              />
            )}
            {showRowLabels && (
              <RowLabelsCanvas
                labels={rowLabels}
                bands={groupBands}
                width={rowLabelW}
                height={height}
                nRows={nRows}
                pixelRatio={pixelRatio}
                colorOf={(g) => cloneColors?.[g]}
                onHover={({ row }, event) => hoverCell(row, null, event)}
                onLeave={clearHover}
                onClick={hasGroups ? handleGroupClick : handleRowClick}
              />
            )}
            <HeatmapCanvas
              width={annotationWidth}
              height={height}
              nRows={nRows}
              cols={annotationCols}
              colorAt={annotationColor}
              pixelRatio={pixelRatio}
              onClick={hasGroups ? handleGroupClick : handleRowClick}
              onHover={({ row }, event) => hoverCell(row, null, event)}
              onLeave={clearHover}
            />
            <div
              className="sc-resize-handle"
              style={{ height, width: 6, flex: "none" }}
              title="Annotation track width (double-click to reset to 14 px)"
              onMouseDown={startStripDrag}
              onDoubleClick={() => dispatch(singleCellActions.updateLayout({ stripWidth: 14 }))}
            />
            {heatmapType === "snv" && snvReady ? (
              <MutationSidePanel
                {...sideProps}
                categoryNode={snvHeader}
                {...snvTrackProps}
                trackLabelSide="right"
                width={heatWidth}
                groupOf={snvOrder === "genomic" ? chromosomeOfVariant : null}
              />
            ) : (
              <div style={{ width: heatWidth }}>
                {active ? (
                  <div ref={heatmapType === "drivers" ? driverWheelBox : wheelBox} style={{ overflow: "hidden", width: heatWidth }}>
                  <HeatmapCanvas
                    style={preview ? { transform: preview, transformOrigin: "0 0" } : undefined}
                    width={active.width ?? heatWidth}
                    height={height}
                    nRows={nRows}
                    cols={active.cols}
                    colorAt={active.colorAt}
                    pixelRatio={pixelRatio}
                    separators={active.axis.separators}
                    onClick={(hit, event) => {
                      handleRowClick(hit, event);
                      // Drivers layer: a click on a cell also opens that driver's drawer
                      if (heatmapType === "drivers" && hit.col >= 0 && driverVisible[hit.col]) dispatch(singleCellActions.updateDriverDrawer(driverVisible[hit.col].key));
                    }}
                    onDrag={heatmapType === "cn" ? handlePan : heatmapType === "junctions" ? junctionDrag : heatmapType === "drivers" ? driverDrag : undefined}
                    onDoubleClick={
                      heatmapType === "cn"
                        ? ({ x }) => handleWheelZoom({ x, deltaY: -500, deltaMode: 0 })
                        : heatmapType === "junctions"
                        ? ({ x }) => junctionWheel({ x, deltaY: -500, deltaMode: 0 })
                        : heatmapType === "drivers"
                        ? ({ x }) => driverWheel({ x, deltaY: -500, deltaMode: 0 })
                        : undefined
                    }
                    onHover={({ row, col }, event) => {
                      if (heatmapType === "drivers") setDriverHover(driverVisible[col]?.key ?? null);
                      hoverCell(row, active.describe(row, col), event);
                    }}
                    onLeave={() => {
                      setDriverHover(null);
                      clearHover();
                    }}
                  />
                  </div>
                ) : (
                  <div className="sc-heatmap-empty" style={{ width: heatWidth, height }}>
                    <Text type="secondary">
                      {heatmapType === "cn" && cnSource.status === "loading"
                        ? t("components.single-cell.heatmap.loading-allelic")
                        : t("components.single-cell.heatmap.no-matrix")}
                    </Text>
                  </div>
                )}
                {active && heatmapType !== "drivers" && (
                  <div className="sc-axis" style={{ width: heatWidth, height: axisHeight }}>
                    {ticks.map((tk, k) => (
                      <span key={`tick-${k}`} className="sc-axis-tick" style={{ left: tk.x, top: AXIS_HEIGHT - 2 }} title={`chr${tk.chromosome}:${tk.label}`}>
                        {tk.label}
                      </span>
                    ))}
                    {ampLabelRow > 0 &&
                      heatmapType === "cn" && (
                        <span className="sc-axis-label" style={{ left: 0, width: heatWidth, top: axisHeight - 14, fontSize: 11, opacity: 0.75 }}>
                          Amplicon zoom: each pixel shows the highest copy number of the segments it covers
                        </span>
                      )}
                    {ampLabelRow > 0 &&
                      domainExtents(domains, heatWidth, DOMAIN_GAP).map(([px0, px1], k) => (
                        <span key={`amp-${k}`} className="sc-axis-label" style={{ left: px0, width: px1 - px0, top: axisHeight - ampLabelRow, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={ampRegions.regions[k] ? `${ampRegions.regions[k].label} (chr${ampRegions.regions[k].chr}:${Math.round(ampRegions.regions[k].start / 1e3)}-${Math.round(ampRegions.regions[k].end / 1e3)} kb)` : ""}>
                          {ampRegions.regions[k]?.label}
                        </span>
                      ))}
                    {active.axis.spans
                      .filter((s) => s.x1 - s.x0 >= 14)
                      .map((s, k) => (
                        <span
                          key={`${s.chromosome}-${k}`}
                          className={heatmapType === "cn" ? "sc-axis-label sc-axis-link" : "sc-axis-label"}
                          style={{ left: s.x0, width: s.x1 - s.x0 }}
                          title={
                            heatmapType === "cn"
                              ? t("components.single-cell.heatmap.zoom-chromosome", { chromosome: s.chromosome })
                              : s.chromosome
                          }
                          onClick={() => {
                            const c = chromoBins[s.chromosome];
                            if (heatmapType === "cn" && c) {
                              dispatch(settingsActions.updateDomains([[c.startPlace, c.endPlace]]));
                            }
                          }}
                        >
                          {s.chromosome}
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}
            {driverBeside && driverMatrix && (
              <div style={{ position: "relative", width: driverBeside.width, flex: "none" }}>
                <div
                  className="sc-width-handle"
                  title={splitTitle}
                  onMouseDown={startSplitDrag("cn")}
                  onDoubleClick={resetSplit}
                />
                <div ref={driverWheelBox} style={{ overflow: "hidden", width: driverBeside.width }}>
                  <HeatmapCanvas
                    width={driverMatrix.width}
                    height={height}
                    nRows={nRows}
                    cols={driverMatrix.cols}
                    colorAt={driverMatrix.colorAt}
                    pixelRatio={pixelRatio}
                    onClick={(hit, event) => {
                      handleRowClick(hit, event);
                      if (hit.col >= 0 && driverVisible[hit.col]) dispatch(singleCellActions.updateDriverDrawer(driverVisible[hit.col].key));
                    }}
                    onDrag={driverDrag}
                    onDoubleClick={({ x }) => driverWheel({ x, deltaY: -500, deltaMode: 0 })}
                    onHover={({ row, col }, event) => {
                      setDriverHover(driverVisible[col]?.key ?? null);
                      hoverCell(row, driverMatrix.describe(row, col), event);
                    }}
                    onLeave={() => {
                      setDriverHover(null);
                      clearHover();
                    }}
                  />
                </div>
              </div>
            )}
            {showSide && (
              <div style={{ position: "relative" }}>
                <div
                  className="sc-width-handle"
                  title={splitTitle}
                  onMouseDown={startSplitDrag(driverBeside ? "drv" : "cn")}
                  onDoubleClick={resetSplit}
                />
                <MutationSidePanel {...sideProps} width={sideWidth} categoryNode={besideHeader} {...snvTrackProps} trackLabelSide="right" />
              </div>
            )}
            {showGenes && (
              <div style={{ position: "relative" }}>
              <div
                className="sc-width-handle"
                title={t("components.single-cell.heatmap.resize-panel")}
                onMouseDown={startWidthDrag(geneWidth, setDragGene, "geneWidth")}
                onDoubleClick={() => dispatch(singleCellActions.updateLayout({ geneWidth: null }))}
              />
              <ExpressionSidePanel
                genes={geneList}
                order={order}
                width={geneWidth}
                height={height}
                pixelRatio={pixelRatio}
                onRowClick={handleRowClick}
                onHover={(row, lines, event) => hoverCell(row, lines, event)}
                onLeave={clearHover}
                onGeneClick={setCardGene}
              />
              </div>
            )}
            {heatmapType === "cn" && (
              <PinnedGenesOverlay left={genomeLeft} width={heatWidth} top={0} bottom={0} />
            )}
            {typeBands.slice(1).map((b) => (
              <div
                key={`type-sep-${b.start}`}
                className="sc-type-sep"
                title={`${b.value}`}
                style={{ position: "absolute", top: (b.start * height) / nRows - 1, height: 0, left: leftPad + treeBlock, right: 0, borderTop: "2px solid rgba(0,0,0,0.55)", pointerEvents: "none", zIndex: 2 }}
              />
            ))}
            {focusGroupRuns.map(([a, b]) => (
              <div
                key={`grp${a}`}
                className="sc-group-focus-band"
                data-group-focus-band
                style={{
                  position: "absolute",
                  top: (a * height) / nRows,
                  height: Math.max(2, ((b - a + 1) * height) / nRows),
                  left: leftPad + treeBlock + labelBlock,
                  right: 0,
                  boxSizing: "border-box",
                  border: "2px solid rgba(250, 140, 22, 0.95)",
                  background: "rgba(250, 140, 22, 0.06)",
                  pointerEvents: "none",
                  zIndex: 2,
                }}
              />
            ))}
            {selectedRuns.map(([a, b]) => (
              <div
                key={`sel${a}`}
                className="sc-select-band"
                style={{
                  top: (a * height) / nRows,
                  height: Math.max(2, ((b - a + 1) * height) / nRows),
                  left: leftPad + treeBlock + labelBlock,
                }}
              />
            ))}
            {hoverRange && (
              <div
                className="sc-hover-band sc-hover-clade"
                style={{
                  top: (hoverRange[0] * height) / nRows,
                  height: Math.max(2, ((hoverRange[1] - hoverRange[0] + 1) * height) / nRows),
                  left: leftPad + treeBlock + labelBlock,
                }}
              />
            )}
            {!hoverRange && hoverRow != null && (
              <div
                className="sc-hover-band"
                style={{
                  top: (hoverRow * height) / nRows,
                  height: Math.max(2, height / nRows),
                  left: leftPad + treeBlock + labelBlock,
                }}
              />
            )}
            {hover && (
              <div ref={hoverTipRef} className="sc-tooltip" style={{ left: Math.max(0, hover.left), top: hover.top }}>
                {hover.lines.map(([k, v]) => (
                  <div key={k}>
                    <span className="sc-tooltip-key">{k}</span> {`${v}`}
                  </div>
                ))}
              </div>
            )}
          </div>
          {!fitToViewport && <HeightHandle
            title={t("components.single-cell.heatmap.resize-height")}
            onResize={(dy) => setDragHeight(clampHeight(baseHeight + dy))}
            onCommit={(dy) => {
              dispatch(singleCellActions.updateLayout({ heatmapHeight: clampHeight(baseHeight + dy) }));
              setDragHeight(null);
            }}
            onReset={() => dispatch(singleCellActions.updateLayout({ heatmapHeight: null }))}
          />}
          <div className="sc-heatmap-footer">
            {picker && heatmapType === "cn" && (
              <div className="sc-legend" data-testid="cn-source-graphs" style={{ fontSize: 12 }}>
                <Text strong type="secondary">CN source = graphs:</Text>{" "}
                <Text type="secondary">each row is one JaBbA genome graph (its segments' integer CN from complex.json): bulk, clone WGS, pseudobulk or single cell, grouped by type (dark lines) and group, no tree.</Text>
              </div>
            )}
            <HeatmapLegend
              type={heatmapType}
              cnMode={cnMode}
              palette={palette}
              hmNorm={hmNorm}
              nRawRows={nRawRows}
              darkPlots={darkPlots}
              snvMetric={showSnvControls ? snvMetric : null}
              snvPl={Boolean(snvReady && snv.data?.pl)}
              snvHom={Boolean(snvReady && snv.data?.hom)}
              snvMax={snvMax}
              maxJunctionCn={junctions.data?.maxCn}
              cloneColors={cloneColors}
              expression={showExpression ? expression : null}
              drivers={heatmapType === "drivers" ? { snvView: layout.driverSnvView === "call" ? "call" : "vaf", colors: driverColors(), palette, entries: driverEntries.map((c) => c.entry), vafColumns: driverEntries.some((c) => c.vafs) } : null}
            />
            {metadataFields.map((f) => (CF_FIELD_NAMES.has(f) ? (
              <Space key={f} size={[6, 0]} wrap className="sc-legend" data-testid="cf-strip-legend" style={{ fontSize: 11 }}>
                <Text strong type="secondary">{f}</Text>
                {lowSupportIds(cfDoc, cfKeyOfField(f)).size > 0 && <Text type="secondary" style={{ fontSize: 11 }}>lighter = TBE &lt; 0.9</Text>}
                {stripLegend(annotationLevels[f] || {}, cells, f, cfDoc?.patient).map((g) => (
                  <span key={g.value} className="sc-legend-item" title={`${g.value} · ${g.cells} cells`}>
                    <span className="sc-legend-swatch" style={{ background: g.color, outline: "1px solid #ccc" }} />
                    <Text type="secondary" style={{ fontSize: 11 }}>{`${g.label} (${g.cells})`}</Text>
                  </span>
                ))}
              </Space>
            ) : (
              <Space key={f} size={4} wrap className="sc-legend">
                <Text strong type="secondary">{fieldLabel(f)}</Text>
                {Object.entries(annotationLevels[f] || {}).map(([level, color]) => (
                  <span key={level} className="sc-legend-item">
                    <span className="sc-legend-swatch" style={{ background: color }} />
                    <Text type="secondary">{level}</Text>
                  </span>
                ))}
              </Space>
            )))}
            {showSignature && <Space size={6} wrap className="sc-legend" data-testid="cell-signature-legend">
              <Text strong type="secondary">{signatureLabel}</Text>
              {signatureNames.map((name) => <span key={name} className="sc-legend-item"><span className="sc-legend-swatch" style={{ background: signatureColor(name, layout.theme) }} /><Text type="secondary">{name}</Text></span>)}
              {signatureMode === "stacked" && <span className="sc-legend-item"><span className="sc-legend-swatch" style={{ background: "#bdbdbd" }} /><Text type="secondary">Other (beyond top 4)</Text></span>}
              <Text type="secondary">{signatureUnavailable ? `not available (${signatureUnavailable})` : signatureMode === "cell" ? "fitted per cell; below 100 mutations: not available" : "fitted per clone, not per cell; subclonal fallback"}</Text>
            </Space>}
            {showPloidy && modalPl != null && (
              <Space size={4} wrap className="sc-legend">
                <Text strong type="secondary">{t("components.single-cell.heatmap.strip-ploidy")}</Text>
                {[[-1.5, "below"], [0, `mode ${modalPl.toFixed(2)}`], [1.5, "above"]].map(([dev, label]) => (
                  <span key={label} className="sc-legend-item">
                    <span className="sc-legend-swatch" style={{ background: ploidyDeviationColor(dev) }} />
                    <Text type="secondary">{label}</Text>
                  </span>
                ))}
                <Text type="secondary">{`bar = 0–${ploidyMax.toFixed(1)}`}</Text>
              </Space>
            )}
            {showTmb && tmbMax != null && (
              <Space size={4} wrap className="sc-legend">
                <Text strong type="secondary">{t("components.single-cell.heatmap.strip-tmb")}</Text>
                <span className="sc-legend-item">
                  <span className="sc-legend-swatch" style={{ background: tmbBarColor({ sensitivity: 1 }) }} />
                  <Text type="secondary">{t("components.single-cell.heatmap.tmb-legend-ok")}</Text>
                </span>
                <span className="sc-legend-item">
                  <span className="sc-legend-swatch" style={{ background: tmbBarColor(null) }} />
                  <Text type="secondary">{t("components.single-cell.heatmap.tmb-legend-nosens")}</Text>
                </span>
                <Text type="secondary">{`bar = 0–${fmtTmb(tmbMax)} mut/Mb`}</Text>
              </Space>
            )}
            <HintLine text={t("components.single-cell.heatmap.hint")} style={{ flex: "1 1 240px" }} />
          </div>
        </div>
        </div>
        </div>
      </Card>
      {isolating && <SnvIsolatePanel snv={snv.data} columns={snvColumns} annot={snvAnnot} branchInfo={isolateBranches} carrierCount={isolateRows ? isolateRows.size : null} patient={sc.patient?.caseReportId || ""} />}
      {siteDrawer && snvReady && snv.data.variants[siteDrawer.c] && (
        <SnvSiteDrawer open onClose={() => setSiteDrawer(null)} snvData={snv.data} variant={snv.data.variants[siteDrawer.c]} order={order} rows={snvRows} clickedRow={siteDrawer.row} cnInfo={snvCn?.[siteDrawer.c] || null} />
      )}
      {branchNode != null && treeLayout?.nodes[branchNode] && (
        <BranchDiffDrawer
          open
          onClose={() => setBranchNode(null)}
          layout={treeLayout}
          node={branchNode}
          snv={snvsByBranch ? snv.data : null}
          variantIdx={snvsByBranch?.get(branchNode) || []}
        />
      )}
      {sc.driverDrawer && findEntryByKey(driverLayer.entries, sc.driverDrawer) && (
        <DriverLayerDrawer
          sigText={driverSigText}
          entry={findEntryByKey(driverLayer.entries, sc.driverDrawer)}
          driverLayer={driverLayer}
          onClose={() => dispatch(singleCellActions.updateDriverDrawer(null))}
        />
      )}
      <GeneInfoDrawer gene={cardGene} onClose={() => setCardGene(null)} />
    </Wrapper>
  );
}
