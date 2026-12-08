import React, { useEffect, useMemo, useState } from "react";
import { Typography } from "antd";
import { CanvasRow } from "./trackRow";
import { TrackLocusContext } from "./locusContext";
import { loadTileCoverage } from "./covTilesLoader";

const { Text } = Typography;

/**
 * Clade rows as CN line rows in the per-row (track) view: the server-side group rows of gos-cov-tiles/1 (mean CN of
 * the member cells, computed by the exporter) drawn like a cell's coverage row, on the same windows and y scales as
 * the cell rows below, in a short scrolling block above them.
 */
export default function TileCladeRows({ covTiles, locus, windows, chromoBins, width, leftW, contentW, gapX, rowH = 44, maxH = 260, groupColor }) {
  const groups = useMemo(() => (covTiles?.idx.units || []).filter((u) => u.kind === "group"), [covTiles]);
  const [cov, setCov] = useState({ map: new Map(), status: "loading", stats: null });
  const windowsKey = (windows || []).map((w) => `${w.chrom}:${Math.round(w.start)}-${Math.round(w.end)}`).join("|");
  useEffect(() => {
    if (!covTiles || !groups.length || !windows?.length || !chromoBins) return undefined;
    let alive = true;
    loadTileCoverage(covTiles, groups.map((g) => g.id), windows, contentW - 2 * gapX, chromoBins)
      .then(({ coverage, stats }) => alive && setCov({ map: coverage, status: "ok", stats }))
      .catch(() => alive && setCov((c) => ({ ...c, status: "error" })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covTiles, groups.length, windowsKey, Math.round(contentW / 50), Boolean(chromoBins)]);
  if (!groups.length) return null;
  return (
    <div style={{ marginBottom: 6 }}>
      <Text type="secondary" style={{ fontSize: 12 }}>{`${groups.length} clade rows: mean CN of member cells, computed server-side (coverage tiles); same windows and y scales as the cell rows below.`}</Text>
      <div style={{ maxHeight: maxH, overflowY: "auto", overflowX: "hidden", borderTop: "1px solid #ddd" }} data-tb-clade-tiles>
        <TrackLocusContext.Provider value={locus}>
          {groups.map((g) => {
            const label = `${g.label}`.replace(/^named:/, "");
            const color = groupColor ? groupColor(label) : "#555";
            return (
              <div key={g.id} style={{ position: "relative", height: rowH, width, borderBottom: "1px solid #eee" }}>
                <div style={{ position: "absolute", left: 0, top: 0, width: leftW - 4, height: rowH, overflow: "hidden", borderLeft: `6px solid ${color}`, paddingLeft: 6, fontSize: 11, lineHeight: "14px" }}>
                  <div style={{ fontWeight: 600, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={g.source || ""}>{label}</div>
                  <div style={{ color: "#777" }}>{`mean of ${g.n_cells}`}</div>
                </div>
                <div style={{ position: "absolute", left: leftW, top: 0, width: contentW }}>
                  <CanvasRow kind="cell" unit={{ id: g.id, label, group: null }} row={{ id: g.id }} graph={null} coverage={cov.map.get(g.id)} graphH={0} covH={rowH} width={contentW} covStatus={cov.status === "error" ? "missing" : cov.status} />
                </div>
              </div>
            );
          })}
        </TrackLocusContext.Provider>
      </div>
    </div>
  );
}
