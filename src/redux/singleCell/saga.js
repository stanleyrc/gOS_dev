import { writeLayout, writePref } from "../../helpers/singleCell/viewSettingsStore";
import { registerUnitSources } from "../../helpers/singleCell/unitSource";
import { mergeSiteQc } from "../../helpers/singleCell/siteQc";
import { isColumnarTable, snvFromColumnar } from "../../helpers/singleCell/snvColumnar";
import { loadColumnarMatrix } from "../../helpers/singleCell/snvColumnarLoader";
import { all, call, put, select, takeEvery, takeLatest } from "redux-saga/effects";
import axios from "axios";
import actions, {
  SC_FETCH_CONCURRENCY,
  SC_FETCHED_TRACKS,
  SC_MAX_TRACK_CELLS,
  SC_LAYOUT_STORAGE_KEY,
  SC_PALETTE_STORAGE_KEY,
} from "./actions";
import { effectiveTracks, hetBlocksToGraph } from "../../helpers/singleCell/hetTracks";
import { arrowScatter, casePath, cellFilesFromBundle, loadCellHeatmapFiles, loadGraphBundle, signatureVersionsPath, tryGet } from "./loaders";
import { PRECOMPUTE_FILES, mergePrecomputeIntoCells } from "../../helpers/singleCell/precompute";
import { getCancelToken } from "../../helpers/cancelToken";
import { loadConfiguredManifestsWithStatus } from "../../helpers/staticManifests";
import { parseNewick, rotateByLeafRank, treeForCells } from "../../helpers/singleCell/newick";
import { linkAppliesTo, readDeepLink, readViewLink } from "../../helpers/singleCell/deepLink";
import { cloneColorMap, defaultCellOrder } from "../../helpers/singleCell/matrix";
import {
  allelicRowFromAllelic,
  cellsForPatient,
  cnRowFromGenome,
  entryType,
  junctionsFromGenomes,
  patientKeyOf,
  snvFromMutations,
  snvFromSparse,
} from "../../helpers/singleCell/cellFiles";
import { orderUnitsByType, pickerConfig, typeOfCell } from "../../helpers/singleCell/trackBrowser/graphPicker";
import { applyGroups, cardViewsOf, groupBlockOrder, groupsOf, readGroupOrder, readGrouping, readSummaryRows, resolveGrouping, summaryCells, summaryGenome } from "../../helpers/singleCell/groupGraphs";
import { parseRnaSummary } from "../../helpers/singleCell/staticRna";
import { normalizeFusions } from "../../helpers/singleCell/rnaFusions";
import { normalizeBreakpointTranscripts, normalizeDnaSupport, normalizeFusionIsoforms } from "../../helpers/singleCell/breakpointRna";
import { normalizeSplicing } from "../../helpers/singleCell/splicing";
import {
  cnDistances,
  hasInformativeSnvs,
  snvDistances,
  upgma,
} from "../../helpers/singleCell/phylogeny";
import { allelicToGenome, dataToGenome } from "../../helpers/utility";
import { BASE_TREE, activeTreeVariant, readTreeVariantParam, variantFile, writeTreeVariantParam } from "../../helpers/singleCell/treeVariants";
import { isCladesFinal, withCladeFinalFields, withPaperTree } from "../../helpers/singleCell/cladesFinal";
import { datasetThresholds } from "../../helpers/singleCell/cellQc"; // brief 113a

const getState = (state) => state;
// Above this many cells, skip on-the-fly tree inference (O(n^2) distances).
const MAX_INFERRED_TREE_CELLS = 3000;

const ok = (data) => ({ status: "ok", data, error: null });
const missing = () => ({ status: "missing", data: null, error: null });
const failed = (error) => ({ status: "error", data: null, error });
const attempt = (fn) => {
  try {
    return ok(fn());
  } catch (error) {
    return failed(error);
  }
};

function* manifestRecords(dataset) {
  const state = yield select(getState);
  const { recordsByDataset } = yield call(
    loadConfiguredManifestsWithStatus,
    [dataset],
    state.CaseReports.manifestRecordsByDataset || {}
  );
  return recordsByDataset[`${dataset.id}`] || Object.values(recordsByDataset)[0] || [];
}

/** Tree from the patient's tree.nwk, else inferred from SNVs, else from copy number. */
function buildTree(treeFile, cellIds, snv, cn, genomeLength, rankOf = null) {
  if (treeFile.status === "ok") {
    try {
      // Keep the parsed tree (source) so views can re-prune it, e.g. to hide clones.
      // A link's ?cloneorder= rotates it so those clones are drawn first.
      const parsed = parseNewick(treeFile.data);
      const source = rankOf ? rotateByLeafRank(parsed, rankOf) : parsed;
      const built = treeForCells(source, cellIds);
      if (built.layout) return { ...ok({ ...built, source }), method: "file" };
    } catch (error) {
      // fall through to inference, but keep the parse error visible
      const inferred = buildTree(missing(), cellIds, snv, cn, genomeLength);
      return { ...inferred, error, fileError: true };
    }
  }
  if (cellIds.length < 2 || cellIds.length > MAX_INFERRED_TREE_CELLS) {
    return { ...missing(), method: null };
  }
  if (snv.status === "ok" && hasInformativeSnvs(snv.data)) {
    const root = upgma(snvDistances(snv.data), cellIds);
    return { ...ok({ ...treeForCells(root, cellIds), source: root }), method: "snv" };
  }
  if (cn.status === "ok" && cn.data.rows.some(Boolean)) {
    const root = upgma(cnDistances(cn.data.rows, genomeLength), cellIds);
    return { ...ok({ ...treeForCells(root, cellIds), source: root }), method: "cn" };
  }
  return { ...missing(), method: null };
}

function* fetchSingleCellData(action = {}) {
  const state = yield select(getState);
  const { dataset, chromoBins, genomeLength } = state.Settings;
  const id = action.caseReportId ?? state.CaseReport.id;
  const metadata = `${id}` === `${state.CaseReport.id}` ? state.CaseReport.metadata : undefined;
  if (!dataset || !id) return;
  const cancelToken = getCancelToken();

  try {
    const records = yield call(manifestRecords, dataset);
    registerUnitSources(records); // combined reports: per-cell files resolve through source_unit
    const own = records.find((r) => `${r.caseReportId ?? r.pair}` === `${id}`) || {};
    const isPatient =
      entryType(metadata) === "patient" || entryType(own) === "patient";
    if (!isPatient) {
      yield put({ type: actions.FETCH_SINGLE_CELL_DATA_MISSING });
      return;
    }
    const patientKey =
      patientKeyOf({ ...own, ...metadata, entry_type: "patient", pair: id }) || `${id}`;
    const recordCells = cellsForPatient(records, patientKey);
    const cellIds = recordCells.map((c) => c.cell_id);

    // Per-cell complex.json + mutations.json, a few cells at a time.
    // Patient-level files: tree, optional SNV matrix (reads at every site,
    // pgv sparse format) and the static RNA summary from export_seurat.R.
    const [treeFile, snvTableFile, rnaCellsFile, rnaGenesFile, signaturesFile, walksFile, rnaFusionsFile, rnaSplicingFile, bpTranscriptsFile, dnaSupportFile, isoformsFile, altTreesFile, siteQcFile, signaturesJointFile, signatureVersionsFile, cladesFinalFile, ampCatalogFile] = yield all([
      call(tryGet, casePath(dataset, id, "tree.nwk"), { cancelToken, responseType: "text" }),
      // SNV matrix: the columnar site table first (snv_matrix.sites.json; its .cells.bin is decoded in a Web Worker while the
      // cell files load), else snv_matrix.json (skilift gos_sc_snv_columnar.py writes both from the same content)
      call(tryGet, casePath(dataset, id, "snv_matrix.sites.json"), { cancelToken }),
      call(tryGet, casePath(dataset, id, "rna/cells.json"), { cancelToken }),
      call(tryGet, casePath(dataset, id, "rna/genes.tsv"), { cancelToken, responseType: "text" }),
      // SigProfilerAssignment fits of preset SNV sets (skilift / gos_sc_upload.R)
      call(tryGet, casePath(dataset, id, "signatures.json"), { cancelToken }),
      // ecDNA / amplicon walks with per-cell copy numbers (skilift sc_export_walks)
      call(tryGet, casePath(dataset, id, "walks.json"), { cancelToken }),
      // per-cell RNA fusions (STAR chimeric + Arriba) and splicing (regtools junctions, intron clusters); optional
      call(tryGet, casePath(dataset, id, "rna/fusions.json"), { cancelToken }),
      call(tryGet, casePath(dataset, id, "rna/splicing.json"), { cancelToken }),
      // RNA across DNA breakpoints + DNA support of RNA-only fusions (skilift breakpoint-RNA exporter); optional
      call(tryGet, casePath(dataset, id, "rna/breakpoint_transcripts.json"), { cancelToken }),
      call(tryGet, casePath(dataset, id, "rna/fusions_dna_support.json"), { cancelToken }),
      call(tryGet, casePath(dataset, id, "rna/fusion_isoforms.json"), { cancelToken }),
      // alternative phylogenies to compare with the current tree (srctools gos_sc_alt_trees.R); optional
      call(tryGet, casePath(dataset, id, "trees/index.json"), { cancelToken }),
      // per-site QC scores for the SNV Site QC track (srctools gos_sc_site_qc.py); optional
      call(tryGet, casePath(dataset, id, "snv_qc.json"), { cancelToken }),
      // joint (patient signature set) refit with bootstrap CIs and subclonal-vs-truncal tests (skilift sc_refit_signatures_joint); optional
      call(tryGet, casePath(dataset, id, "signatures_joint.json"), { cancelToken }),
      // the same SBS96 fit under several SNV-set definitions, assignment flows and artifact diagnostics (skilift gos_sc_signature_versions.py); optional
      // preview hook: ?sigdata=<url prefix> reads <prefix><patient>/signature_versions.json instead (staged files not in the live data dir)
      call(tryGet, signatureVersionsPath(dataset, id), { cancelToken }),
      // the paper's final clades on the paper tree (srctools fo_clade_hierarchy_261130/fp2_export_gos.py); optional
      call(tryGet, casePath(dataset, id, "clades_final.json"), { cancelToken }),
      // per-patient amplicon catalog for "Zoom to an amplicon" (srctools ho_demo_261202); optional, else the walks
      call(tryGet, casePath(dataset, id, "amplicon_catalog.json"), { cancelToken }),
    ]);
    // Precomputed outputs (srctools precompute pipeline); each may be missing ("not yet computed").
    const precomputeKeys = Object.keys(PRECOMPUTE_FILES);
    const columnar = snvTableFile.status === "ok" && isColumnarTable(snvTableFile.data) ? snvTableFile.data : null;
    const snvDensePromise = columnar
      ? loadColumnarMatrix(casePath(dataset, id, columnar.matrix.file), columnar, cellIds).catch((error) => ({ error }))
      : null;
    const precomputeFiles = yield all(
      precomputeKeys.map((k) => call(tryGet, casePath(dataset, id, PRECOMPUTE_FILES[k]), { cancelToken }))
    );
    const precompute = Object.fromEntries(precomputeKeys.map((k, i) => [k, precomputeFiles[i]]));
    const pcData = (k) => (precompute[k].status === "ok" ? precompute[k].data : null);
    // brief 74: cell groups (cells_bundle.json "groups"): members take the group as clone; one summary row per group
    const bundle = yield call(loadGraphBundle, dataset, id, cancelToken);
    // brief 95: a report may offer several groupings (bundle.groupings, ?gby=), e.g. plate x clade vs joint clade
    const grouping = resolveGrouping(bundle, readGrouping(typeof window !== "undefined" ? window.location.search : ""));
    const groups = groupsOf(grouping.groups);
    // brief 95: a cells report and its pseudobulk-graph picker shown as one card (card_views on either record)
    const cardViews = cardViewsOf(bundle, metadata, own);
    const grouped = groups.length ? applyGroups(recordCells, groups) : { cells: recordCells, clones: [] };
    const cells = grouped.cells;
    const cellsWithPrecompute = mergePrecomputeIntoCells(cells, {
      qc: pcData("qc"),
      sphase: pcData("sphase"),
      telomeres: pcData("telomeres"),
      calls: pcData("calls"),
      mtdna: pcData("mtdna"),
      covQc: pcData("covQc"),
    });
    const cellFiles = {};
    const genomeErrors = [];
    // brief 66: one graph bundle per report (cells_bundle.json) instead of one complex.json + mutations.json per cell;
    // cells the bundle lacks (added after it was built, or with mutations.json) still load one by one
    const rest = [];
    cellIds.forEach((cellId) => {
      const r = cellFilesFromBundle(bundle, cellId);
      if (r) cellFiles[r.cellId] = { genome: r.genome, mutations: r.mutations };
      else rest.push(cellId);
    });
    if (typeof window !== "undefined") window.__gosGraphBundle = { cells: cellIds.length, fromBundle: cellIds.length - rest.length, t: performance.now() };
    // a pool (not lock-step batches): a slow response no longer holds up the other slots
    const results = [];
    const step = Math.max(SC_FETCH_CONCURRENCY * 8, Math.ceil(rest.length / 20));
    for (let k = 0; k < rest.length; k += step) {
      const chunk = rest.slice(k, k + step);
      let next = 0;
      const worker = async () => {
        while (next < chunk.length) {
          const cellId = chunk[next];
          next += 1;
          results.push(await loadCellHeatmapFiles(dataset, cellId, cancelToken));
        }
      };
      yield call(() => Promise.all(Array.from({ length: Math.min(SC_FETCH_CONCURRENCY, chunk.length) }, worker)));
      yield put({
        type: actions.FETCH_SINGLE_CELL_DATA_PROGRESS,
        loadingPercentage: Math.round((100 * (cellIds.length - rest.length + k + chunk.length)) / Math.max(1, cellIds.length)),
      });
    }
    results.forEach((r) => {
      cellFiles[r.cellId] = { genome: r.genome, mutations: r.mutations };
      if (r.genomeError) genomeErrors.push(r.cellId);
    });

    const genomes = {};
    const mutations = {};
    cellIds.forEach((cellId) => {
      if (cellFiles[cellId].genome) genomes[cellId] = cellFiles[cellId].genome;
      if (cellFiles[cellId].mutations) mutations[cellId] = cellFiles[cellId].mutations;
    });

    const anyGenome = Object.keys(genomes).length > 0;
    const anyMutations = Object.keys(mutations).length > 0;
    const cn = anyGenome
      ? attempt(() => ({
          cells: cellIds,
          rows: cellIds.map((cellId) =>
            genomes[cellId] ? cnRowFromGenome(genomes[cellId], chromoBins) : null
          ),
          failedCells: genomeErrors,
        }))
      : missing();
    const junctionsRaw = anyGenome
      ? attempt(() => junctionsFromGenomes(cellIds, genomes, chromoBins))
      : missing();
    const junctions =
      junctionsRaw.status === "ok" && junctionsRaw.data.junctions.length === 0
        ? missing()
        : junctionsRaw;
    const siteQc = siteQcFile.status === "ok" ? siteQcFile.data : null;
    const snvDense = snvDensePromise ? yield snvDensePromise : null;
    const snvMatrixFile =
      snvDense && !snvDense.error ? { status: "columnar" } : yield call(tryGet, casePath(dataset, id, "snv_matrix.json"), { cancelToken });
    const snvRaw =
      snvMatrixFile.status === "columnar"
        ? attempt(() => snvFromColumnar(columnar, snvDense, cellIds, chromoBins, { mergeQc: (sparse) => mergeSiteQc(sparse, siteQc) }))
        : snvMatrixFile.status === "ok"
        ? attempt(() => snvFromSparse(mergeSiteQc(snvMatrixFile.data, siteQc), cellIds, chromoBins))
        : anyMutations
        ? attempt(() => snvFromMutations(cellIds, mutations, chromoBins))
        : missing();
    if (typeof window !== "undefined") {
      // perf probes: where the SNV matrix came from and how long the worker decode took
      window.__gosSnvLoad = { source: snvMatrixFile.status === "columnar" ? "columnar" : snvMatrixFile.status === "ok" ? "snv_matrix.json" : "none", sites: snvRaw.data?.variants?.length ?? 0, decodeMs: snvDense?.ms ?? null, t: performance.now() };
    }
    const rna =
      rnaCellsFile.status === "ok" && rnaGenesFile.status === "ok"
        ? attempt(() => parseRnaSummary(rnaCellsFile.data, rnaGenesFile.data))
        : missing();
    const snv =
      snvRaw.status === "ok" && snvRaw.data.variants.length === 0 ? missing() : snvRaw;

    const viewLink = linkAppliesTo(readDeepLink(), `${id}`) ? readViewLink() : null;
    const cloneRank = new Map((viewLink?.cloneOrder || []).map((c, i) => [c, i]));
    const cloneOfCell = new Map(cells.map((c) => [`${c.cell_id}`, c.clone_id]));
    const rankOf = cloneRank.size ? (name) => cloneRank.get(cloneOfCell.get(`${name}`)) : null;
    // Branch-length version of the tree (trees/index.json `default` / ?treebl=): same topology as tree.nwk, other units
    const cladesFinal = cladesFinalFile.status === "ok" && isCladesFinal(cladesFinalFile.data) ? cladesFinalFile : missing();
    // the paper tree of clades_final.json is offered as a drawable tree (and drawn by default)
    const altIndex = withPaperTree(altTreesFile.status === "ok" ? altTreesFile.data : null, cladesFinal.status === "ok" ? cladesFinal.data : null);
    let treeVariant = BASE_TREE;
    let drawnTreeFile = treeFile;
    const wantVariant = activeTreeVariant(altIndex, readTreeVariantParam());
    if (wantVariant !== BASE_TREE) {
      const variantFileRes = yield call(tryGet, casePath(dataset, id, variantFile(wantVariant)), { cancelToken, responseType: "text" });
      if (variantFileRes.status === "ok") {
        drawnTreeFile = variantFileRes;
        treeVariant = wantVariant;
      }
    }
    // a graph-picker report (metadata graph_picker: bulk, clone WGS, pseudobulk and cell graphs side by side) has no tree:
    // rows stay in type order (declared types, then group, then name); no tree is inferred from these mixed graphs
    const picker = pickerConfig(metadata?.graph_picker ? metadata : own);
    const tree = picker && treeFile.status !== "ok" ? { ...missing(), method: "picker" } : buildTree(drawnTreeFile, cellIds, snv, cn, genomeLength, rankOf);
    let order = defaultCellOrder(cells);
    if (picker) {
      const typeById = new Map(cells.map((c) => [c.cell_id, typeOfCell(c, picker)]));
      order = orderUnitsByType(order.map((cid) => ({ id: cid })), typeById, picker).map((u) => u.id);
    }
    if (tree.status === "ok") {
      const unplaced = new Set(tree.data.unplaced);
      order = [...tree.data.layout.leaves, ...order.filter((c) => unplaced.has(c))];
    }
    // brief 74: groups -> rows in group blocks (each led by its summary row; cells in the tree's order inside a block),
    // unless the link (?gorder=tree) or the bundle (row_order "tree") asks for the tree: summary rows then go below it
    let shownTree = tree;
    let shownCells = cellsWithPrecompute;
    let shownCn = cn;
    if (groups.length) {
      const search = typeof window !== "undefined" ? window.location.search : "";
      const withSummary = readSummaryRows(search);
      const sums = withSummary ? summaryCells(groups, patientKey) : [];
      // brief 82: group blocks by default even with a tree.nwk (cells keep the tree's order inside their block, so a
      // clade's rows are contiguous); ?gorder=tree, or a bundle with row_order "tree", keeps the tree layout
      if (readGroupOrder(search, bundle?.row_order) === "groups") {
        order = groupBlockOrder(order, groups, { summary: withSummary });
        shownTree = { ...missing(), method: "groups" };
      } else {
        order = [...order, ...sums.map((c) => c.cell_id)];
      }
      if (sums.length) {
        registerUnitSources(sums); // a summary row's tracks (cell tracks panel) read its group's graph folder
        shownCells = [...cellsWithPrecompute, ...sums];
        if (cn.status === "ok") {
          const byId = new Map(groups.map((g) => [g.id, g]));
          shownCn = {
            ...cn,
            data: {
              ...cn.data,
              cells: [...cn.data.cells, ...sums.map((c) => c.cell_id)],
              rows: [...cn.data.rows, ...sums.map((c) => cnRowFromGenome(summaryGenome(byId.get(c.sc_group).segments), chromoBins))],
            },
          };
        }
      }
    }

    yield put({
      type: actions.FETCH_SINGLE_CELL_DATA_SUCCESS,
      patient: { caseReportId: `${id}`, patientKey, datasetId: `${dataset.id}` },
      // + per-cell final-clade labels (clade, flat clades, lineage) so every panel can group / color by them
      cells: withCladeFinalFields(shownCells, cladesFinal.status === "ok" ? cladesFinal.data : null),
      precompute,
      cloneColors: cloneColorMap(cells, [...grouped.clones, ...(metadata?.clones || own.clones || [])]),
      groups: groups.length ? groups.map(({ segments, ...g }) => g) : null,
      groupings: grouping.groupings,
      grouping: grouping.active,
      cardViews,
      order,
      tree: shownTree,
      cn: shownCn,
      snv,
      junctions,
      rna,
      signatures: signaturesFile.status === "ok" ? signaturesFile : missing(),
      signaturesJoint: signaturesJointFile.status === "ok" ? signaturesJointFile : missing(),
      signatureVersions: signatureVersionsFile.status === "ok" ? signatureVersionsFile : missing(),
      walks: walksFile.status === "ok" ? walksFile : missing(),
      rnaFusions: rnaFusionsFile.status === "ok" ? attempt(() => normalizeFusions(rnaFusionsFile.data)) : missing(),
      rnaSplicing: rnaSplicingFile.status === "ok" ? attempt(() => normalizeSplicing(rnaSplicingFile.data)) : missing(),
      rnaBreakpoint: bpTranscriptsFile.status === "ok" ? attempt(() => normalizeBreakpointTranscripts(bpTranscriptsFile.data)) : missing(),
      rnaIsoforms: isoformsFile.status === "ok" ? attempt(() => normalizeFusionIsoforms(isoformsFile.data)) : missing(),
      rnaDnaSupport: dnaSupportFile.status === "ok" ? attempt(() => normalizeDnaSupport(dnaSupportFile.data)) : missing(),
      altTrees: altIndex ? { ...(altTreesFile.status === "ok" ? altTreesFile : ok(altIndex)), data: altIndex } : missing(),
      cladesFinal,
      scDefaults: dataset.scDefaults || null,
      covQcBase: datasetThresholds(dataset, own), // brief 113a: per-dataset coverage-QC defaults (dATAC MAPD 0.35)
      ampliconCatalog: ampCatalogFile.status === "ok" ? ampCatalogFile : missing(),
      treeVariant,
      cellFiles,
      selectedCellIds: [],
    });
  } catch (error) {
    if (axios.isCancel(error)) return;
    yield put({ type: actions.FETCH_SINGLE_CELL_DATA_FAILED, error });
  }
}

/** Draw another branch-length version of the tree (same cells and splits): fetch it, rebuild the layout and order. */
function* switchTreeVariant(action) {
  const state = yield select(getState);
  const { dataset, genomeLength } = state.Settings;
  const sc = state.SingleCell;
  if (!dataset || !sc.patient || sc.loading) return;
  const index = sc.altTrees?.status === "ok" ? sc.altTrees.data : null;
  const name = activeTreeVariant(index, action.name);
  writeTreeVariantParam(name, index);
  if (name === sc.treeVariant) return;
  const file = yield call(tryGet, casePath(dataset, sc.patient.caseReportId, variantFile(name)), { responseType: "text" });
  if (file.status !== "ok") {
    yield put({ type: actions.SC_TREE_VARIANT_LOADED, treeVariant: sc.treeVariant, tree: sc.tree, order: sc.order, error: `not available (${variantFile(name)} could not be read)` });
    return;
  }
  const cellIds = sc.cells.map((c) => c.cell_id);
  const viewLink = linkAppliesTo(readDeepLink(), `${sc.patient.caseReportId}`) ? readViewLink() : null;
  const cloneRank = new Map((viewLink?.cloneOrder || []).map((c, i) => [c, i]));
  const cloneOfCell = new Map(sc.cells.map((c) => [`${c.cell_id}`, c.clone_id]));
  const rankOf = cloneRank.size ? (n) => cloneRank.get(cloneOfCell.get(`${n}`)) : null;
  const tree = buildTree(file, cellIds, sc.snv, sc.cn, genomeLength, rankOf);
  let order = defaultCellOrder(sc.cells);
  if (tree.status === "ok") {
    const unplaced = new Set(tree.data.unplaced);
    order = [...tree.data.layout.leaves, ...order.filter((c) => unplaced.has(c))];
  }
  yield put({ type: actions.SC_TREE_VARIANT_LOADED, treeVariant: name, tree, order, error: null });
}

/** Fetch per-cell files for selected cells and toggled tracks not yet loaded. */
function* ensurePerCellTracks() {
  const { SingleCell } = yield select(getState);
  if (SingleCell.loading || SingleCell.missing) return;
  const cells = SingleCell.selectedCellIds.slice(0, SC_MAX_TRACK_CELLS);
  const tracks = effectiveTracks(SingleCell.visibleTracks, SingleCell.hetMode).filter((t) => SC_FETCHED_TRACKS[t]);
  const requests = [];
  cells.forEach((cellId) =>
    tracks.forEach((track) => {
      if (!SingleCell.perCell[cellId]?.[track]) {
        requests.push(put(actions.requestPerCellTrack(cellId, track)));
      }
    })
  );
  if (requests.length) yield all(requests);
}

const cellMetadataCache = new Map();
function* cellMetadata(dataset, cellId, cancelToken) {
  const key = `${dataset.id}/${cellId}`;
  if (!cellMetadataCache.has(key)) {
    const res = yield call(tryGet, casePath(dataset, cellId, "metadata.json"), { cancelToken });
    const record = res.status === "ok" ? (Array.isArray(res.data) ? res.data[0] : res.data) : null;
    if (cellMetadataCache.size > 500) cellMetadataCache.clear();
    cellMetadataCache.set(key, record || {});
  }
  return cellMetadataCache.get(key);
}

function* fetchPerCellTrack(action) {
  const { cellId, track } = action;
  const state = yield select(getState);
  const { dataset, chromoBins } = state.Settings;
  const filename = SC_FETCHED_TRACKS[track];
  if (!dataset || !filename) return;
  const cancelToken = getCancelToken();
  const done = (type, extra = {}) => put({ type, cellId, track, ...extra });

  try {
    const arrow = filename.endsWith(".arrow");
    const res = yield call(tryGet, casePath(dataset, cellId, filename), {
      cancelToken,
      responseType: arrow ? "arraybuffer" : "json",
    });
    if (res.status === "missing") {
      yield done(actions.SC_PER_CELL_TRACK_MISSING);
      return;
    }
    if (res.status === "error") {
      yield done(actions.SC_PER_CELL_TRACK_FAILED, { error: res.error });
      return;
    }
    let data;
    if (arrow) {
      const meta = yield call(cellMetadata, dataset, cellId, cancelToken);
      const [slope, intercept] =
        track === "coverage"
          ? [meta.cov_slope, meta.cov_intercept]
          : [meta.hets_slope, meta.hets_intercept];
      data = arrowScatter(res.data, Number(slope), Number(intercept), track === "coverage");
    } else {
      const raw = res.data || { settings: {}, intervals: [], connections: [] };
      data = track === "hetblocks" ? dataToGenome(hetBlocksToGraph(raw), chromoBins) : dataToGenome(allelicToGenome(raw), chromoBins);
    }
    yield done(actions.SC_PER_CELL_TRACK_SUCCESS, { data });
  } catch (error) {
    if (axios.isCancel(error)) return;
    yield done(actions.SC_PER_CELL_TRACK_FAILED, { error });
  }
}

/** Each cell's allelic.json as major/minor rows, fetched the first time a non-total CN mode is shown. */
function* loadAllelic() {
  const state = yield select(getState);
  const { SingleCell } = state;
  const { dataset, chromoBins } = state.Settings;
  if (SingleCell.cnMode === "total" || SingleCell.allelic.status !== "loading" || !dataset) return;
  const cellIds = SingleCell.cells.map((c) => c.cell_id);
  const cancelToken = getCancelToken();
  try {
    const rows = [];
    for (let k = 0; k < cellIds.length; k += SC_FETCH_CONCURRENCY) {
      const batch = cellIds.slice(k, k + SC_FETCH_CONCURRENCY);
      const results = yield all(
        batch.map((cellId) => call(tryGet, casePath(dataset, cellId, "allelic.json"), { cancelToken }))
      );
      results.forEach((r) => {
        rows.push(r.status === "ok" ? allelicRowFromAllelic(r.data, chromoBins) : null);
      });
    }
    const loaded = rows.some(Boolean)
      ? { status: "ok", data: { cells: cellIds, rows }, error: null }
      : { status: "missing", data: null, error: null };
    yield put({ type: actions.SC_ALLELIC_LOADED, allelic: loaded });
  } catch (error) {
    if (axios.isCancel(error)) return;
    yield put({ type: actions.SC_ALLELIC_FAILED, error });
  }
}

/** CN-mapped SNVs of the open patient (cn_mapped_snvs.sites.json + .cells.bin), decoded in a Web Worker. */
function* loadCnMapped() {
  const state = yield select(getState);
  const { SingleCell } = state;
  const { dataset, chromoBins } = state.Settings;
  const id = SingleCell.patient?.caseReportId;
  if (!dataset || !id || SingleCell.cnMapped.status !== "loading") return;
  const done = (cnMapped) => put({ type: actions.SC_CN_MAPPED_LOADED, patient: id, cnMapped });
  try {
    const tab = yield call(tryGet, casePath(dataset, id, "cn_mapped_snvs.sites.json"));
    if (tab.status !== "ok" || !isColumnarTable(tab.data)) {
      yield done({ status: "missing", data: null, error: null, reason: tab.status === "error" ? "cn_mapped_snvs.sites.json could not be read" : "no CN-aware mapping exported for this patient" });
      return;
    }
    const cellIds = SingleCell.snv.status === "ok" ? SingleCell.snv.data.cells : SingleCell.cells.map((c) => c.cell_id);
    const dense = yield call(loadColumnarMatrix, casePath(dataset, id, tab.data.matrix.file), tab.data, cellIds);
    const data = snvFromColumnar(tab.data, dense, cellIds, chromoBins);
    const meta = { method: tab.data.method || null, created: tab.data.created || null, validation: tab.data.validation || null, decodeMs: dense.ms ?? null };
    yield done({ status: "ok", data, meta, error: null });
  } catch (error) {
    yield done({ status: "error", data: null, error });
  }
}

function* persistPalette() {
  const { SingleCell } = yield select(getState);
  try {
    writePref(SC_PALETTE_STORAGE_KEY, JSON.stringify(SingleCell.palette)); // no-op unless saving is on
  } catch (error) {
    // storage unavailable (private window): keep the in-memory palette only
  }
}

function* persistLayout() {
  const { SingleCell } = yield select(getState);
  try {
    writeLayout(SC_LAYOUT_STORAGE_KEY, SingleCell.layout); // no-op unless saving is on
  } catch (error) {
    // storage unavailable: keep the in-memory layout only
  }
}

function* actionWatcher() {
  yield takeLatest(actions.SC_LAYOUT_UPDATED, persistLayout);
  yield takeLatest(actions.SC_CN_MODE_UPDATED, loadAllelic);
  yield takeLatest(actions.SC_CN_MAPPED_REQUEST, loadCnMapped);
  yield takeLatest(actions.SC_PALETTE_UPDATED, persistPalette);
  yield takeLatest(actions.FETCH_SINGLE_CELL_DATA_REQUEST, fetchSingleCellData);
  yield takeLatest(actions.SC_TREE_VARIANT_REQUEST, switchTreeVariant);
  yield takeEvery(
    [
      actions.FETCH_SINGLE_CELL_DATA_SUCCESS,
      actions.SC_SELECTION_UPDATED,
      actions.SC_VISIBLE_TRACKS_UPDATED,
      actions.SC_HET_MODE_UPDATED,
    ],
    ensurePerCellTracks
  );
  yield takeEvery(actions.SC_PER_CELL_TRACK_REQUEST, fetchPerCellTrack);
}

export default function* rootSaga() {
  yield all([actionWatcher()]);
}
