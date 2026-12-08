import React, { useEffect, useMemo, useState } from "react";
import { Checkbox, Col, Space, Typography } from "antd";
import ScatterPlotPanel from "../scatterPlotPanel";
import ScErrorBoundary from "./errorBoundary";
import { casePath, tryGet } from "../../redux/singleCell/loaders";
import { openBigWig } from "../../helpers/singleCell/trackBrowser/bigwig";
import { rangeReader } from "../../helpers/singleCell/trackBrowser/rangeFetch";
import { gunzipAll, parsePeaks } from "../../helpers/singleCell/trackBrowser/peaks";
import {
  GROUP_ATAC_FILE,
  atacEntryFor,
  cnByChrom,
  domainsToRegions,
  parseGroupAtac,
  peaksToPoints,
  signalToPoints,
} from "../../helpers/singleCell/groupAtac";

const { Text } = Typography;
const HEIGHT = 120;
const WIDTH_PX = 1200; // pixel columns the bigWig zoom level is picked for
const DEBOUNCE_MS = 250;

const indexCache = new Map(); // dataPath + report -> Promise<index | null>
const bwCache = new Map(); // url -> Promise<bigWig>
const peaksCache = new Map(); // url -> Promise<Map>

/** atac_groups.json of a report (brief 94), fetched once; null when the report has none. */
export function loadGroupAtacIndex(dataset, report) {
  if (!dataset || !report) return Promise.resolve(null);
  const key = `${dataset.dataPath}${report}`;
  if (!indexCache.has(key)) {
    indexCache.set(
      key,
      tryGet(casePath(dataset, report, GROUP_ATAC_FILE))
        .then((r) => (r.status === "ok" ? parseGroupAtac(r.data) : null))
        .catch(() => null)
    );
  }
  return indexCache.get(key);
}

export function useGroupAtacIndex(dataset, report) {
  const [index, setIndex] = useState(null);
  useEffect(() => {
    let alive = true;
    setIndex(null);
    loadGroupAtacIndex(dataset, report).then((ix) => alive && setIndex(ix));
    return () => {
      alive = false;
    };
  }, [dataset, report]);
  return index;
}

const urlOf = (dataset, rel) => `${dataset.dataPath}${rel}`;
function bigWigOf(url) {
  if (!bwCache.has(url)) {
    const p = openBigWig(rangeReader(url));
    p.catch(() => bwCache.delete(url));
    bwCache.set(url, p);
  }
  return bwCache.get(url);
}
function peaksOf(url) {
  if (!peaksCache.has(url)) {
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${res.status} at ${url}`);
        return res.arrayBuffer();
      })
      .then((buf) => parsePeaks(gunzipAll(buf)));
    p.catch(() => peaksCache.delete(url));
    peaksCache.set(url, p);
  }
  return peaksCache.get(url);
}

/**
 * ATAC of one group (brief 94): the pool's signal (bigWig, CPM per 1 kb), ATAC / CN (signal divided by the shown graph's
 * CN, times its ploidy) and the MACS3 peaks, for the shown loci; reloaded (debounced) when the loci change.
 * entry: atacEntryFor(...); intervals: the shown graph's intervals (chromosome, startPoint, endPoint, y) or null.
 */
export function GroupAtacTracks({ entry, index, dataset, chromoBins, domains, intervals = null, ploidy = null }) {
  const [show, setShow] = useState(true);
  const [state, setState] = useState({ status: "loading" });
  const perCopy = useMemo(() => (intervals && intervals.length ? { byChrom: cnByChrom(intervals), ploidy: Number(ploidy) || 2 } : null), [intervals, ploidy]);
  const bwUrl = entry?.bigwig ? urlOf(dataset, entry.bigwig) : null;
  const pkUrl = entry?.peaks ? urlOf(dataset, entry.peaks) : null;
  useEffect(() => {
    if (!show || !bwUrl || !dataset) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const { regions, bpPerPixel } = domainsToRegions(domains, chromoBins, WIDTH_PX);
        const [parts, peaks] = await Promise.all([
          bwUrl
            ? bigWigOf(bwUrl).then(async (bw) => {
                // one region at a time: the range reader's page cache then serves the shared index / zoom pages once
                const parts = [];
                for (let i = 0; i < regions.length; i += 1) {
                  const r = regions[i];
                  const res = await bw.readRegion(r.chrom, r.start, r.end, { bpPerPixel }); // eslint-disable-line no-await-in-loop
                  if (!alive) return null;
                  parts.push({ chrom: r.chrom, values: res.values });
                }
                return parts;
              })
            : Promise.resolve(null),
          pkUrl ? peaksOf(pkUrl).catch(() => null) : Promise.resolve(null),
        ]);
        if (!alive) return;
        setState({
          status: "ok",
          signal: parts ? signalToPoints(parts, chromoBins) : null,
          perCopy: parts && perCopy ? signalToPoints(parts, chromoBins, { perCopy }) : null,
          peaks: peaks ? peaksToPoints(peaks, regions, chromoBins) : null,
        });
      } catch (error) {
        if (alive) setState({ status: "error", error });
      }
    }, DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [show, dataset, domains, chromoBins, bwUrl, pkUrl, perCopy]);
  if (!entry) return null;
  const cells = entry.n_cells != null ? `${entry.n_cells} cells` : "";
  const frags = entry.fragments != null ? ` · ${Number(entry.fragments).toLocaleString()} ATAC fragments` : "";
  const plot = (key, data, title, yAxisTitle) =>
    data && (
      <Col span={24} key={key} data-group-atac-track={key}>
        <ScErrorBoundary resetKey={`${entry.group}|${key}`}>
          <ScatterPlotPanel
            {...{
              loading: false,
              ...data,
              error: null,
              filename: `${entry.group}_${key}.png`,
              title,
              chromoBins,
              visible: true,
              height: HEIGHT,
              yAxisTitle,
              yAxis2Title: yAxisTitle,
              commonRangeY: null,
            }}
          />
        </ScErrorBoundary>
      </Col>
    );
  return (
    <>
      <Col span={24} data-group-atac={entry.group}>
        <Space size={8} wrap>
          <Checkbox checked={show} onChange={(e) => setShow(e.target.checked)}>
            <Text strong>ATAC</Text>
          </Checkbox>
          <Text type="secondary">
            {`pool ${entry.pool}${cells ? ` · ${cells}` : ""}${frags}${entry.note ? ` · ${entry.note}` : ""}${index?.citation ? ` · ${index.citation}` : ""}`}
          </Text>
          {show && state.status === "loading" && <Text type="secondary">loading ATAC…</Text>}
          {show && state.status === "error" && <Text type="danger">{`ATAC not available (${state.error?.message || "read error"})`}</Text>}
        </Space>
      </Col>
      {show && state.status === "ok" && [
        plot("signal", state.signal, `ATAC signal · ${entry.group} (A-read fragments, CPM per 1 kb bin)`, "ATAC CPM"),
        plot(
          "per_copy",
          state.perCopy,
          `ATAC / CN · ${entry.group} (signal ÷ graph CN × ploidy: accessibility with copy number removed)`,
          "ATAC CPM per copy × ψ"
        ),
        plot("peaks", state.peaks, `ATAC peaks · ${entry.group} (MACS3 q 0.05; point = summit, y = fold enrichment)`, "fold enrichment"),
      ]}
    </>
  );
}

/** ATAC under a graph unit of a picker report (row id -> group), when the report has atac_groups.json. */
export function UnitAtacTracks({ unitId, report, dataset, chromoBins, domains, intervals = null, ploidy = null }) {
  const index = useGroupAtacIndex(dataset, report);
  const entry = useMemo(() => atacEntryFor(index, { unit: unitId }), [index, unitId]);
  if (!entry) return null;
  return <GroupAtacTracks {...{ entry, index, dataset, chromoBins, domains, intervals, ploidy }} />;
}
