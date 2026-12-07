import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { Alert, Button, Card, Space, Switch, Typography } from "antd";
import { CloseOutlined } from "@ant-design/icons";
import igv from "../../helpers/singleCell/igvLazy";
import singleCellActions, { SC_MAX_TRACK_CELLS } from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import { casePath } from "../../redux/singleCell/loaders";
import { domainToLoci, lociToDomains } from "../../helpers/igvUtil";
import { toGlobal } from "../../helpers/singleCell/matrix";
import { buildIgvTracks, DNA_READS_FILE, lociString, sortBrowserAltFirst } from "../../helpers/singleCell/igvTracks";
import Wrapper from "./index.style";
import { Provenance } from "./hintLine";
import useCellLabels from "./useCellLabels";
import { extraBamTrack, readsProtoFlags } from "../../helpers/singleCell/reads/devFlag";

// gOS read viewer prototype (dev flag readsproto=1): its own chunk, never loaded otherwise
const GosReadsView = lazy(() => import("./reads/gosReadsView"));

const { Text } = Typography;
const WINDOW = 60; // bp either side of the clicked site
// igv.js keeps ~50 px for its axis on the left and ~50 px for the track
// gear/scrollbar on the right: the same margins as gOS genome plots, so the
// navigation insets line its data area up with the heatmap columns.
const IGV_GUTTER = { left: 0, right: 0 };
export const SC_READS_FILE = DNA_READS_FILE;
// RNA slices shown alongside the DNA cells (event popup, RNA fusion popup)
export const SC_MAX_RNA_TRACKS = 12;

let genomeListPromise = null;
const loadGenomeList = () => {
  if (!genomeListPromise) {
    genomeListPromise = axios.get("igvGenomes.json").then((r) => r.data);
    genomeListPromise.catch(() => (genomeListPromise = null));
  }
  return genomeListPromise;
};

const sameDomain = (a, b, tolerance = 2) =>
  a && b && Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance;

/**
 * Reads for one or more cells at a site (opened by clicking a mutation in the
 * heatmaps). Each cell folder holds reads.bam (+ .bai): reads around the
 * patient's mutation sites and the cell's junction breakpoints, cut from the
 * cell's full alignment so it can be served from the web folder.
 *
 * view.rnaTracks ([{ rna_id, bam, patientId }]) adds per-cell RNA slices
 * (rna/reads/<rna_id>.bam, grouped and coloured by the ZF fusion tag);
 * view.window overrides the bp shown either side of each locus.
 *
 * Laid out on the heatmap's genomic columns. With "zoom genome views" on, the
 * heatmap, navigation and cell tracks follow IGV's window and vice versa.
 */
function CellIgvPanelInner({ view: viewProp = null, embedded = false, dataset: datasetProp = null }) {
  const { t } = useTranslation("common");
  const cellLabels = useCellLabels();
  const dispatch = useDispatch();
  const storeView = useSelector((state) => state.SingleCell.igv);
  const view = viewProp || storeView;
  const selectedCellIds = useSelector((state) => state.SingleCell.selectedCellIds);
  const plotInsets = useSelector((state) => state.SingleCell.plotInsets);
  const sync = useSelector((state) => state.SingleCell.layout.igvSync) && !embedded;
  const { dataset: storeDataset, chromoBins, domains } = useSelector((state) => state.Settings);
  const dataset = datasetProp || storeDataset;
  const reference = dataset?.reference || "hg38";
  const containerRef = useRef(null);
  const browserRef = useRef(null);
  // a browser being created (igv.createBrowser is async): later runs wait for it instead of creating a second one
  const creatingRef = useRef(null);
  const unmountedRef = useRef(false);
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const domainsRef = useRef(domains);
  domainsRef.current = domains;
  const [error, setError] = useState(null);
  const proto = useMemo(() => readsProtoFlags(), []);
  const protoExtra = proto.on ? extraBamTrack(proto.bam) : null;

  // one locus, or several (e.g. both fusion breakpoints) shown side by side
  const loci = view ? (view.loci?.length ? view.loci : [{ chromosome: view.chromosome, position: view.position }]) : [];
  const locus = view ? lociString(loci, view.window || WINDOW) : null;
  const cellIds = view ? (view.cellIds || []).slice(0, SC_MAX_TRACK_CELLS) : [];
  const rnaTracks = view ? (view.rnaTracks || []).slice(0, SC_MAX_RNA_TRACKS) : [];
  const key = [...cellIds, ...rnaTracks.map((r) => `rna:${r.patientId}/${r.rna_id}`)].join("|");

  // Opening a site (or turning sync on) zooms every genome view to it.
  useEffect(() => {
    if (!view || !sync) return;
    const g = toGlobal(chromoBins, view.chromosome, view.position);
    if (!Number.isFinite(g)) return;
    const next = [Math.max(1, Math.round(g - WINDOW)), Math.round(g + WINDOW)];
    if (!(domains.length === 1 && sameDomain(domains[0], next))) {
      dispatch(settingsActions.updateDomains([next]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sync]);

  // Genome views zoomed or panned elsewhere: move IGV with them.
  useEffect(() => {
    const browser = browserRef.current;
    if (!browser || !sync || !domains.length) return;
    const target = domainToLoci(chromoBins, domains[0]);
    const current = browser.currentLoci ? browser.currentLoci()[0] : null;
    if (target && current !== target) {
      try {
        const now = current ? lociToDomains(chromoBins, current)[0] : null;
        if (!sameDomain(now, domains[0])) browser.search(target);
      } catch (e) {
        browser.search(target);
      }
    }
  }, [domains, sync, chromoBins]);

  useEffect(() => {
    if (!view || !containerRef.current) return undefined;
    let cancelled = false;
    const tracks = buildIgvTracks({
      dnaCellIds: cellIds,
      rnaTracks,
      pooled: view.pooled || null,
      pathFor: (folder, file) => casePath(dataset, folder, file),
      sortAt: { chromosome: view.chromosome, position: view.position },
      dnaHeight: view.dnaHeight || (rnaTracks.length ? 200 : 260),
      labelFor: cellLabels.label,
    });
    if (protoExtra) tracks.push({ ...protoExtra });
    const ids = tracks.map((tr) => tr.id);
    const run = async () => {
      try {
        setError(null);
        if (!browserRef.current && creatingRef.current) {
          await creatingRef.current.catch(() => null);
          if (cancelled || unmountedRef.current) return;
        }
        if (!browserRef.current) {
          const create = (async () => {
            const genomeList = await loadGenomeList();
            // The genome list's hg38 entry carries genome-wide annotation tracks
            // (RefSeq, ~20 MB); reads around one site don't need them.
            const entry = (genomeList || []).find((g) => g.id === reference);
            const browser = await igv.createBrowser(containerRef.current, {
              genome: entry ? { ...entry, tracks: [] } : reference,
              loadDefaultGenomes: false,
              locus,
              tracks,
              showCenterGuide: true,
              minimumBases: 1,
            });
            browserRef.current = browser;
            // IGV panned or zoomed: genome views follow when sync is on.
            browser.on("locuschange", (referenceFrames) => {
              if (!syncRef.current) return;
              const frame = referenceFrames?.[0];
              const loc = frame?.getLocusString ? frame.getLocusString() : browser.currentLoci?.()[0];
              if (!loc) return;
              try {
                const next = lociToDomains(chromoBins, loc.replace(/,/g, ""));
                const cur = domainsRef.current;
                if (next?.[0] && !(cur.length === 1 && sameDomain(cur[0], next[0]))) {
                  dispatch(settingsActions.updateDomains([next[0]]));
                }
              } catch (e) {
                // unparseable locus (e.g. "all"): leave the genome views as they are
              }
            });
            return browser;
          })();
          creatingRef.current = create;
          try {
            await create;
          } finally {
            if (creatingRef.current === create) creatingRef.current = null;
          }
          // closed while IGV was starting: drop the browser it made
          if (unmountedRef.current && browserRef.current) {
            igv.removeBrowser(browserRef.current);
            browserRef.current = null;
          }
          return;
        }
        const browser = browserRef.current;
        const loadedTracks = browser.findTracks ? browser.findTracks("type", "alignment") : [];
        const loaded = loadedTracks.map((tr) => tr.id);
        loadedTracks.filter((tr) => !ids.includes(tr.id)).forEach((tr) => browser.removeTrackByName(tr.name));
        // names follow the cell-label setting (id stays the pair id)
        loadedTracks.forEach((tr) => {
          const want = tracks.find((x) => x.id === tr.id);
          if (want && tr.name !== want.name) {
            tr.name = want.name;
            try { tr.trackView?.repaintViews?.(); } catch (e) { /* label repaints on the next draw */ }
          }
        });
        const fresh = tracks.filter((tr) => !loaded.includes(tr.id));
        if (fresh.length) await browser.loadTrackList(fresh);
        await browser.search(locus);
        // the locus changed within this panel: re-sort so alt-carrying reads stay on top
        sortBrowserAltFirst(browser, view.chromosome, view.position);
      } catch (e) {
        if (!cancelled) setError(e?.message || `${e}`);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, locus, view != null, cellLabels.mode, cellLabels.map]);

  // Tear the browser down when the panel closes.
  useEffect(() => {
    if (view) return undefined;
    if (browserRef.current) {
      igv.removeBrowser(browserRef.current);
      browserRef.current = null;
    }
    return undefined;
  }, [view]);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (browserRef.current) igv.removeBrowser(browserRef.current);
      browserRef.current = null;
    };
  }, []);

  if (!view) return null;
  // dev flag: the same tracks drawn by the gOS prototype, beside igv.js
  const protoPane = (igvPane) => {
    if (!proto.on) return igvPane;
    const protoTracks = buildIgvTracks({
      dnaCellIds: cellIds,
      rnaTracks,
      pooled: view.pooled || null,
      pathFor: (folder, file) => casePath(dataset, folder, file),
      labelFor: cellLabels.label,
    });
    if (protoExtra) protoTracks.push(protoExtra);
    return (
      <div className="sc-reads-proto" style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 50%", width: "50%", minWidth: 0 }}>
          <Text type="secondary" className="sc-hint">igv.js (current)</Text>
          {/* side by side: drop the heatmap-inset margins so igv.js gets the whole half */}
          {React.cloneElement(igvPane, { style: undefined })}
        </div>
        <div style={{ flex: "1 1 50%", width: "50%", minWidth: 0, marginTop: 8 }}>
          <Text type="secondary" className="sc-hint">gOS reads (prototype)</Text>
          <Suspense fallback={<Text type="secondary">loading…</Text>}>
            <GosReadsView tracks={protoTracks} locus={locus} sortAt={view.position} reference={reference} />
          </Suspense>
        </div>
      </div>
    );
  };
  const others = selectedCellIds.filter((id) => !cellIds.includes(id));
  if (embedded) {
    return (
      <Wrapper>
        {error && <Alert type="warning" showIcon className="sc-alert" message={error} />}
        {protoPane(<div ref={containerRef} className="sc-igv sc-light-island" />)}
      </Wrapper>
    );
  }
  return (
    <Wrapper>
      <Card
        size="small"
        title={
          <Space wrap>
            <span>{t("components.single-cell.igv.title")}</span><Provenance id="reads" />
            <Text type="secondary">
              {view.label} · {cellIds.map(cellLabels.label).join(", ")}
            </Text>
          </Space>
        }
        extra={
          <Space wrap>
            <Space size={6}>
              <Switch
                size="small"
                checked={sync}
                onChange={(checked) => dispatch(singleCellActions.updateLayout({ igvSync: checked }))}
              />
              <Text>{t("components.single-cell.igv.sync")}</Text>
            </Space>
            {others.length > 0 && (
              <Button
                size="small"
                onClick={() =>
                  dispatch(singleCellActions.openIgv({ ...view, cellIds: [...cellIds, ...others].slice(0, SC_MAX_TRACK_CELLS) }))
                }
              >
                {t("components.single-cell.igv.add-selected", { count: Math.min(others.length, SC_MAX_TRACK_CELLS - cellIds.length) })}
              </Button>
            )}
            <Button size="small" type="text" icon={<CloseOutlined />} onClick={() => dispatch(singleCellActions.closeIgv())} />
          </Space>
        }
      >
        <Text type="secondary" className="sc-hint">
          {t("components.single-cell.igv.note")}
        </Text>
        {error && <Alert type="warning" showIcon className="sc-alert" message={error} />}
        {protoPane(
          <div
            ref={containerRef}
            className="sc-igv sc-light-island"
            style={{
              marginLeft: Math.max(0, plotInsets.left + IGV_GUTTER.left),
              marginRight: Math.max(0, plotInsets.right + IGV_GUTTER.right),
            }}
          />
        )}
      </Card>
    </Wrapper>
  );
}

// A dataset may turn read views off (datasets.json scDefaults.noReads, e.g. the talk demo: no BAM / read slices served).
export default function CellIgvPanel(props) {
  const ds = useSelector((state) => state.Settings.dataset);
  const own = props?.dataset || ds;
  if (own?.scDefaults?.noReads) return null;
  return <CellIgvPanelInner {...props} />;
}
