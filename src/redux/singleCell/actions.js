import { DEFAULT_SELECTION as DEFAULT_DRIVER_SELECTION } from "../../helpers/singleCell/driverLayer";
import { DEFAULT_SIGNATURE_TRACK } from "../../helpers/singleCell/cellSignatures";

// Tracks shown for each selected cell. Coverage and total CN are on by
// default; the others are toggles. All come from the cell's own case folder.
export const SC_TRACKS = ["total", "coverage", "allelic", "hetsnps", "mutations"];
// Only total CN by default: coverage files are large (~30 MB per cell).
export const SC_DEFAULT_TRACKS = ["total"];
// Tracks fetched on demand when a cell is selected (total CN and SNVs are
// already loaded for the heatmaps).
export const SC_FETCHED_TRACKS = {
  coverage: "coverage.arrow",
  allelic: "allelic.json",
  hetsnps: "hetsnps.arrow",
  // het SNPs aggregated per allelic-CN segment; shown instead of hetsnps in block mode (not a toggle of its own)
  hetblocks: "hetblocks.json",
  // AmpliconArchitect amplicon graph (gGraph json); only offered when the dataset lists it in extraCellTracks
  aa: "aa_graph.json",
};
// Tracks a dataset can opt into (datasets.json `extraCellTracks`), e.g. ["aa"] for bulk AA comparisons.
export const SC_OPTIONAL_TRACKS = ["aa"];
/** Track toggles of a dataset: the standard ones plus its opted-in optional tracks. */
export const datasetTracks = (dataset) => [...SC_TRACKS, ...SC_OPTIONAL_TRACKS.filter((t) => (dataset?.extraCellTracks || []).includes(t))];
// Each coverage/het-SNP plot is its own WebGL canvas; browsers cap live contexts.
export const SC_MAX_TRACK_CELLS = 6;
// Cells fetched in parallel while building the patient view.
export const SC_FETCH_CONCURRENCY = 8;
// Browser-local copy-number colour choices.
export const SC_PALETTE_STORAGE_KEY = "gos.singleCell.cnPalette";
export const SC_LAYOUT_STORAGE_KEY = "gos.singleCell.layout";
// Layout preferences: tree width (px), heatmap row height ("auto" or px per
// row), and whether the UMAP and cell table show in the Single-Cell tab.
// clipBranches shortens outlier branches (e.g. a normal outgroup) so tumour
// structure stays visible; hiddenClones drops those clones from the tree and
// heatmap; igvSync zooms every genome view to the site IGV shows.
export const SC_DEFAULT_LAYOUT = {
  treeWidth: 220,
  figureStyle: "clean", // shared chart drawing style (helpers/singleCell/figureStyle)
  figuresViewStyle: null, // Paper figures view style; null = "paper" (the manuscript look)
  rowHeight: "auto",
  compactHeader: false, // thin patient header and gene / karyotype track (Single-Cell tab toggle "Compact header")
  showUmap: false,
  showCellTable: false,
  clipBranches: true,
  hiddenClones: [],
  selectedClones: [], // isolate: when non-empty only these clones show (helpers/singleCell/cloneSelect.js)
  qcExcludeRules: [], // global cell filter: QC flags whose cells every view drops (helpers/singleCell/precompute.js)
  excludedCells: [], // manually excluded cell ids (global cell filter)
  hideLowQc: false, // hide cells failing the coverage QC thresholds in every view (helpers/singleCell/cellQc.js; ?hidelowqc=1)
  covQcThresholds: null, // edited coverage QC thresholds { mapd, zero, cn0, segs }; null = defaults (?qcthr=)
  igvSync: true,
  heatmapHeight: null, // px; null = from rowHeight
  navHeight: 240, // px of the gene + cytoband tracks above the heatmap
  showGenePanel: true, // expression of the RNA tab's picked genes beside the heatmap
  pinnedGenes: [], // genes marked across the heatmap and cell tracks
  annotationFields: ["state", "Region_Annotation"], // cell metadata strips beside the clone strip
  signatureTrack: DEFAULT_SIGNATURE_TRACK,
  cellSignatureMode: "auto", // per-cell fit when available; otherwise dominant signature of the clone fit
  keepToolbar: false, // opt-in: keep the heatmap controls header sticky while scrolling
  keepGeneTrack: false, // keep the gene track in the pinned navigation while scrolling
  sideWidth: null, // px of the mutation panel beside the CN heatmap (null = auto)
  geneWidth: null, // px of the gene expression panel (null = auto)
  snvCategories: null, // SNV sites shown, by where they map on the tree (null = all)
  snvTracks: null, // annotation tracks over the SNV columns (helpers/singleCell/snvAnnot.js); null = default (tree site + driver)
  snvAnnotFilter: null, // site filter set by clicking track values: { track: { values } | { min, max } }
  snvLabel: null, // column labels of the mutation matrices: gene | protein | position | none (null = protein)
  snvNaColor: null, // "Missing (no coverage)" colour of the mutation matrices: null/"white" (default, drawn blue) or "grey"
  hmNorm: null, // CN heatmap colour: null = raw CN, "ploidy" = log2(CN / row ploidy), diverging (URL hmnorm=ploidy; brief 63)
  ampZoom: null, // "Zoom to amplicons" (walk intervals side by side in the genome view; URL ampzoom=1)
  snvMarkNoRead: false, // genotype matrix: draw no-read sites pale blue instead of white (like REF)
  snvFiltersHidden: false, // collapse the filter bar to a one-line stub (filters stay active)
  snvLegendHidden: false, // hide the annotation-track legend rows
  snvIsolate: false, // isolate the filtered sites: where they sit (branch counts, carrier cells), table and fit
  snvCellphyOnly: false, // only the sites CellPhy built the tree from
  snvDriversOnly: false, // only OncoKB driver sites
  snvSelected: [], // mutations selected on the heatmap (variant ids; URL snsel=); helpers/singleCell/snvSelection.js
  snvSelectedOnly: false, // show only the selected mutations (acts as a site filter)
  snvPaintSelected: false, // branch SNV counts for the selected mutations only
  snvCarrierMode: "any", // Show carriers: cells with any / all of the selected mutations
  snvSets: {}, // named mutation sets per patient: { [patient]: [{ name, ids }] }
  stripWidth: 14, // px per annotation strip beside the heatmaps (clone, state, region, ...)
  snvSiteIds: null, // only these SNV sites (e.g. picked in Filtered Events); null = no restriction
  snvCnMapped: false, // add the CN-mapped sites (copy-number-altered regions placed on the tree; cn_mapped_snvs.sites.json) to the SNV matrix and tree; URL cnmapped=1
  showSignatures: true, // SBS signature panel below the heatmap
  theme: "tableau", // categorical colour theme (helpers/singleCell/themes.js)
  branchSnvs: false, // SNV counts on the tree branches
  drivers: DEFAULT_DRIVER_SELECTION, // Drivers heatmap layer: { preset, add, remove, filters } (helpers/singleCell/driverLayer.js); shared with the Report tab
  spMap: "beside", // slide-tag tissue map: beside the heatmap or below (helpers/singleCell/spatialLayout.js)
  spWidth: 480, // px of the tissue map column when beside
  spHidden: null, // collapsed spatial-tab sections; null = compact when beside, none when below
  driverColPx: null, // Drivers layer: px per driver column (null = auto fit); URL drvw=
  cnDrivers: false, // show the Drivers layer as a block beside the copy-number heatmap; URL cndrv=1
  driverSnvView: "vaf", // Drivers layer SNV columns: "vaf" (per-cell alt / depth) or "call" (genotype call); URL drvsnv=call
  driverBranches: false, // mark the branch where each shown driver arises
};

const actions = {
  FETCH_SINGLE_CELL_DATA_REQUEST: "FETCH_SINGLE_CELL_DATA_REQUEST",
  SC_GROUP_SEL_UPDATED: "SC_GROUP_SEL_UPDATED",
  SC_GROUP_ONLY_UPDATED: "SC_GROUP_ONLY_UPDATED",
  FETCH_SINGLE_CELL_DATA_PROGRESS: "FETCH_SINGLE_CELL_DATA_PROGRESS",
  FETCH_SINGLE_CELL_DATA_SUCCESS: "FETCH_SINGLE_CELL_DATA_SUCCESS",
  FETCH_SINGLE_CELL_DATA_FAILED: "FETCH_SINGLE_CELL_DATA_FAILED",
  FETCH_SINGLE_CELL_DATA_MISSING: "FETCH_SINGLE_CELL_DATA_MISSING",

  SC_SELECTION_UPDATED: "SC_SELECTION_UPDATED",
  SC_VISIBLE_TRACKS_UPDATED: "SC_VISIBLE_TRACKS_UPDATED",
  SC_HET_MODE_UPDATED: "SC_HET_MODE_UPDATED",
  SC_HEATMAP_TYPE_UPDATED: "SC_HEATMAP_TYPE_UPDATED",
  SC_SNV_ORDER_UPDATED: "SC_SNV_ORDER_UPDATED",
  SC_SNV_METRIC_UPDATED: "SC_SNV_METRIC_UPDATED",
  SC_CN_MODE_UPDATED: "SC_CN_MODE_UPDATED",
  SC_ALLELIC_LOADED: "SC_ALLELIC_LOADED",
  SC_ALLELIC_FAILED: "SC_ALLELIC_FAILED",
  SC_PALETTE_UPDATED: "SC_PALETTE_UPDATED",
  SC_SIDE_PANEL_UPDATED: "SC_SIDE_PANEL_UPDATED",
  SC_HOVER_UPDATED: "SC_HOVER_UPDATED",
  SC_LAYOUT_UPDATED: "SC_LAYOUT_UPDATED",
  SC_RNA_FIELD_ADDED: "SC_RNA_FIELD_ADDED",
  SC_CELL_FIELD_ADDED: "SC_CELL_FIELD_ADDED",
  SC_PLOT_INSETS_UPDATED: "SC_PLOT_INSETS_UPDATED",
  SC_IGV_OPENED: "SC_IGV_OPENED",
  SC_IGV_CLOSED: "SC_IGV_CLOSED",

  SC_PER_CELL_TRACK_REQUEST: "SC_PER_CELL_TRACK_REQUEST",
  SC_PER_CELL_TRACK_SUCCESS: "SC_PER_CELL_TRACK_SUCCESS",
  SC_PER_CELL_TRACK_MISSING: "SC_PER_CELL_TRACK_MISSING",
  SC_PER_CELL_TRACK_FAILED: "SC_PER_CELL_TRACK_FAILED",
  SC_DRIVER_FOCUS_UPDATED: "SC_DRIVER_FOCUS_UPDATED",
  SC_DRIVER_DRAWER_UPDATED: "SC_DRIVER_DRAWER_UPDATED",
  SC_CN_MAPPED_REQUEST: "SC_CN_MAPPED_REQUEST",
  SC_CN_MAPPED_LOADED: "SC_CN_MAPPED_LOADED",
  SC_TREE_VARIANT_REQUEST: "SC_TREE_VARIANT_REQUEST",
  SC_TREE_VARIANT_LOADED: "SC_TREE_VARIANT_LOADED",

  // caseReportId: load another patient than the open case report (cohort figures)
  fetchSingleCellData: (caseReportId) => ({ type: actions.FETCH_SINGLE_CELL_DATA_REQUEST, caseReportId }),
  // brief 95: the ticked cell groups (whole clades) and "Show selected only"
  updateGroupSelection: (ids) => ({ type: actions.SC_GROUP_SEL_UPDATED, ids }),
  updateGroupOnly: (only) => ({ type: actions.SC_GROUP_ONLY_UPDATED, only }),
  /** CN-mapped SNVs (cn_mapped_snvs.sites.json + .cells.bin) of the open patient, fetched the first time the toggle is on. */
  fetchCnMapped: () => ({ type: actions.SC_CN_MAPPED_REQUEST }),
  /** Driver opened in the Drivers tab: driverKey(event) from helpers/singleCell/driverContrast, or null. */
  updateDriverFocus: (key) => ({ type: actions.SC_DRIVER_FOCUS_UPDATED, key }),
  /** Open (key) or close (null) the driver drawer on the Drivers heatmap layer. */
  updateDriverDrawer: (key) => ({ type: actions.SC_DRIVER_DRAWER_UPDATED, key }),
  updateSelection: (cellIds) => ({
    type: actions.SC_SELECTION_UPDATED,
    cellIds,
  }),
  updateVisibleTracks: (tracks) => ({
    type: actions.SC_VISIBLE_TRACKS_UPDATED,
    tracks,
  }),
  /** "snps" | "blocks": how the Het SNPs track is drawn. */
  updateHetMode: (hetMode) => ({ type: actions.SC_HET_MODE_UPDATED, hetMode }),
  updateHeatmapType: (heatmapType) => ({
    type: actions.SC_HEATMAP_TYPE_UPDATED,
    heatmapType,
  }),
  updateSnvOrder: (snvOrder) => ({
    type: actions.SC_SNV_ORDER_UPDATED,
    snvOrder,
  }),
  updateSnvMetric: (snvMetric) => ({ type: actions.SC_SNV_METRIC_UPDATED, snvMetric }),
  /** "total" | "major" | "minor"; major/minor load each cell's allelic.json on first use. */
  updateCnMode: (cnMode) => ({ type: actions.SC_CN_MODE_UPDATED, cnMode }),
  /** palette: { preset, total: [hex], allelic: [hex], missing: hex } */
  updatePalette: (palette) => ({ type: actions.SC_PALETTE_UPDATED, palette }),
  updateSidePanel: (visible) => ({ type: actions.SC_SIDE_PANEL_UPDATED, visible }),
  /** Cell under the pointer in any linked view (heatmap, tree, UMAP), or null. */
  updateHover: (cellId) => ({ type: actions.SC_HOVER_UPDATED, cellId }),
  /** patch of SC_DEFAULT_LAYOUT keys; saved in this browser */
  updateLayout: (patch) => ({ type: actions.SC_LAYOUT_UPDATED, patch }),
  /** Draw another branch-length version of the tree (trees/index.json entry name; "gos" = tree.nwk). */
  requestTreeVariant: (name) => ({ type: actions.SC_TREE_VARIANT_REQUEST, name }),
  /** Add (or replace) a computed RNA metadata field, e.g. k-means clusters: values keyed by RNA displayId. */
  addRnaField: (name, values, numeric = false) => ({ type: actions.SC_RNA_FIELD_ADDED, name, values, numeric }),
  /** Add a categorical field to the DNA cells (values keyed by cell id), e.g. carriers of an event. */
  addCellField: (name, values) => ({ type: actions.SC_CELL_FIELD_ADDED, name, values }),
  /** Pixels between the heatmap card's content edges and its genomic columns, minus genome-plot margins. */
  updatePlotInsets: (insets) => ({ type: actions.SC_PLOT_INSETS_UPDATED, insets }),
  /** Show reads for cells at a locus: { cellIds, chromosome, position, label } */
  openIgv: (view) => ({ type: actions.SC_IGV_OPENED, view }),
  closeIgv: () => ({ type: actions.SC_IGV_CLOSED }),
  requestPerCellTrack: (cellId, track) => ({
    type: actions.SC_PER_CELL_TRACK_REQUEST,
    cellId,
    track,
  }),
};

export default actions;
