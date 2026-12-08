import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Typography } from "antd";
import { cnColorer, packRGBA } from "../../../helpers/singleCell/matrix";
import { pxToBp, toGlobal } from "../../../helpers/singleCell/trackBrowser/locus";
import { cnAt, heatLayout, paintCovRow, rowAtY } from "../../../helpers/singleCell/trackBrowser/heatRows";
import { loadTileCoverage } from "./covTilesLoader";
import { drawTree } from "./draw";

const { Text } = Typography;
const hexRgb = (h) => {
  const m = `${h || "#999999"}`.replace("#", "");
  const v = m.length === 3 ? m.split("").map((c) => c + c).join("") : m.padEnd(6, "9");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
};

/**
 * CN heat map of every cell (tree order) plus the server-side clade rows of gos-cov-tiles/1, in one canvas painted
 * with one ImageData pass, on the track browser's own x mapping (slots, leftW + gapX), so it lines up exactly with
 * the ruler, genes and junction tracks above it.
 */
export default function HeatRowsPanel({ covTiles, cellUnits, groupColor, windows, slots, leftW, gapX, width, chromoBins, treeLayout = null, treeW = 0, cellH = 2, cladeH = 12, maxH = 680 }) {
  const palette = useSelector((s) => s.SingleCell.palette);
  const colorOf = useMemo(() => cnColorer(palette, "total"), [palette]);
  const canvasRef = useRef(null);
  const [cov, setCov] = useState({ map: new Map(), stats: null, status: "loading" });
  const [paintMs, setPaintMs] = useState(null);
  const [hover, setHover] = useState(null);

  const groups = useMemo(() => (covTiles?.idx.units || []).filter((u) => u.kind === "group"), [covTiles]);
  const cells = useMemo(() => (cellUnits || []).filter((u) => covTiles?.rowOf.has(u.id)), [cellUnits, covTiles]);
  const missingCells = (cellUnits || []).length - cells.length;
  const { rows, height } = useMemo(() => heatLayout(groups.map((g) => g.id), cells.map((c) => c.id), cladeH, cellH), [groups, cells, cladeH, cellH]);
  const unitInfo = useMemo(() => new Map([...groups.map((g) => [g.id, g]), ...cells.map((c) => [c.id, c])]), [groups, cells]);

  const contentW = Math.max(10, width - leftW);
  const windowsKey = (windows || []).map((w) => `${w.chrom}:${Math.round(w.start)}-${Math.round(w.end)}`).join("|");
  useEffect(() => {
    if (!covTiles || !windows?.length || !chromoBins) return undefined;
    let alive = true;
    setCov((c) => ({ ...c, status: "loading" }));
    loadTileCoverage(covTiles, rows.map((r) => r.id), windows, contentW - 2 * gapX, chromoBins)
      .then(({ coverage, stats }) => alive && setCov({ map: coverage, stats, status: "ok" }))
      .catch(() => alive && setCov((c) => ({ ...c, status: "error" })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covTiles, windowsKey, rows.length, Math.round(contentW / 50), Boolean(chromoBins)]);

  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !height) return;
    const t0 = performance.now();
    cv.width = width;
    cv.height = height;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(width, height);
    const px = new Uint32Array(img.data.buffer);
    const left = leftW + gapX;
    rows.forEach((r) => {
      const u = unitInfo.get(r.id);
      const bar = packRGBA(hexRgb(r.kind === "group" ? "#555555" : groupColor(u?.group)));
      for (let yy = r.y0; yy < r.y0 + r.h; yy += 1) px.fill(bar, yy * width + leftW - 10, yy * width + leftW - 4);
      paintCovRow(px, width, r.y0, r.h, cov.map.get(r.id), slots, left, chromoBins, colorOf);
    });
    ctx.putImageData(img, 0, 0);
    // clade labels (left of the bars)
    ctx.font = "10px sans-serif";
    ctx.fillStyle = "#333";
    ctx.textBaseline = "middle";
    rows.forEach((r) => {
      if (r.kind !== "group") return;
      const g = unitInfo.get(r.id);
      const label = `${`${g.label}`.replace(/^named:/, "")} (${g.n_cells})`;
      ctx.fillText(label.length > 26 ? `${label.slice(0, 25)}…` : label, 4, r.y0 + r.h / 2);
    });
    // the tree beside the cell rows (leaves at their row centres), as in the per-row view
    if (treeLayout && treeW > 0) {
      const centers = new Map(rows.filter((r) => r.kind === "cell").map((r) => [r.id, r.y0 + r.h / 2]));
      ctx.save();
      drawTree(ctx, treeLayout, (id) => centers.get(id) ?? -1000, treeW, 0, height, (id) => groupColor(unitInfo.get(id)?.group));
      ctx.restore();
    }
    const ms = Math.round(performance.now() - t0);
    setPaintMs(ms);
    try {
      window.__tbHeatStats = { rows: rows.length, width, height, paintMs: ms, ...(cov.stats || {}) };
    } catch (e) {
      // no window
    }
  }, [cov, rows, unitInfo, slots, width, height, leftW, gapX, chromoBins, colorOf, groupColor, treeLayout, treeW]);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xx = e.clientX - rect.left - leftW - gapX;
    const r = rowAtY(rows, e.clientY - rect.top);
    const s = (slots || []).find((sl) => xx >= sl.x0 && xx <= sl.x0 + sl.width);
    if (!r || !s) return setHover(null);
    const bp = Math.round(pxToBp(s, xx - s.x0));
    const cn = cnAt(cov.map.get(r.id), toGlobal(chromoBins, s.window.chrom, bp));
    const u = unitInfo.get(r.id);
    const who = r.kind === "group" ? `${`${u.label}`.replace(/^named:/, "")}: mean CN of ${u.n_cells} cells (server-side)` : `${u.label || r.id}${u.group != null ? ` · ${u.group}` : ""}`;
    return setHover({ cx: e.clientX, cy: e.clientY, text: `${who}\nchr${s.window.chrom}:${bp.toLocaleString()}  CN ${Number.isFinite(cn) ? cn.toFixed(2) : "not available"}` });
  };

  if (!covTiles) return null;
  const st = cov.stats;
  return (
    <div>
      <Text type="secondary" style={{ fontSize: 12 }}>
        {`CN heat map: ${cells.length} cells in tree order${missingCells > 0 ? ` (${missingCells} without tiles not shown)` : ""} + ${groups.length} clade rows (mean CN of member cells, computed server-side). `}
        {st ? `${st.res >= 1e6 ? `${st.res / 1e6} Mb` : `${st.res / 1e3} kb`} bins · ${st.requests} range reads · ${(st.bytes / 1024).toFixed(0)} kB · read ${st.fetchMs} ms · painted ${paintMs ?? "…"} ms` : cov.status === "error" ? "tiles not available (read failed)" : "reading tiles…"}
      </Text>
      <div style={{ maxHeight: maxH, overflowY: "auto", overflowX: "hidden", borderTop: "1px solid #ddd", position: "relative" }}>
        <canvas ref={canvasRef} data-tb-heat onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: "block", width, height, imageRendering: "pixelated" }} />
      </div>
      {hover && (
        <div style={{ position: "fixed", left: hover.cx + 14, top: hover.cy + 14, background: "rgba(255,255,255,0.97)", border: "1px solid #ccc", borderRadius: 4, padding: "4px 8px", fontSize: 12, pointerEvents: "none", whiteSpace: "pre", zIndex: 1000 }}>
          {hover.text}
        </div>
      )}
    </div>
  );
}
