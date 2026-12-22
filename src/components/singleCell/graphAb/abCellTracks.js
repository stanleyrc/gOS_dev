import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Button, Space, Tag, Typography } from "antd";
import { CloseOutlined } from "@ant-design/icons";
import { graphShapes, sharedTop, sliceOf } from "../../../helpers/singleCell/graphAb";
import { chromosomeSpans, domainExtents, genomicTicks } from "../../../helpers/singleCell/matrix";
import { placesToWindow } from "../../../helpers/singleCell/trackBrowser/locus";
import { fontCss } from "../../../helpers/singleCell/plotTheme";
import usePlotTheme from "../usePlotTheme";
import { drawGenes, setupCanvas } from "../trackBrowser/draw";

const { Text } = Typography;
const LEFT = 44;
const RIGHT = 8;
const GAP = 8;
const GENE_H = 44;
const COV_H = 90;
const GRAPH_H = 150;
const AXIS_H = 30;
const GENE_SPAN = 2.5e7; // genes are drawn for windows up to this width
const ALT = "#e6261f";
const LOOSE = "#1668b8";
const fmtPos = (e) => `chr${e.chr}:${Math.round(e.pos).toLocaleString("en-US")}`;
const cn = (v) => (v == null || !Number.isFinite(v) ? "n/a" : `${+v.toFixed(2)}`);

/** Coverage dots, thinned to about four per pixel when the window holds more. */
function drawCoverage(ctx, cov, extents, y, color) {
  ctx.fillStyle = color;
  extents.forEach(([px0, px1, d]) => {
    const [i0, i1] = sliceOf(cov.x, d);
    const step = Math.max(1, Math.floor((i1 - i0) / ((px1 - px0) * 4)));
    const size = Math.max(1.6, Math.min(4, (px1 - px0) / Math.max(1, i1 - i0) / 2)); // larger dots when few are in view
    for (let i = i0; i < i1; i += step) {
      const v = cov.y[i];
      if (!Number.isFinite(v)) continue;
      ctx.fillRect(LEFT + px0 + ((cov.x[i] - d[0]) / (d[1] - d[0])) * (px1 - px0) - size / 2, y(v) - size / 2, size, size);
    }
  });
}

/** Segments in chromosome colors, junction arcs and loose ends; pushes hover targets { pts, text }. */
function drawGraph(ctx, shapes, extents, y, top, bottom, max, chromoBins, hits) {
  const place = (g) => {
    const e = extents.find(([, , d]) => g >= d[0] && g <= d[1]);
    return e ? LEFT + e[0] + ((g - e[2][0]) / (e[2][1] - e[2][0])) * (e[1] - e[0]) : null;
  };
  const yc = (v) => Math.max(top + 4, y(v));
  shapes.alts.forEach((j) => {
    const xa = place(j.a.g);
    const xb = place(j.b.g);
    if (xa == null && xb == null) return;
    ctx.strokeStyle = ALT;
    ctx.lineWidth = 1.2;
    const pts = [];
    const text = `Junction ${fmtPos(j.a)} to ${fmtPos(j.b)}: CN ${cn(j.cn)}${j.title ? ` (${j.title})` : ""}`;
    ctx.beginPath();
    if (xa != null && xb != null) {
      const ya = yc(j.a.cn);
      const yb = yc(j.b.cn);
      const hi = Math.min(ya, yb);
      const peak = hi - Math.max(8, Math.min(hi - top - 2, 12 + Math.abs(xb - xa) * 0.3));
      const cy = 2 * peak - (ya + yb) / 2;
      ctx.moveTo(xa, ya);
      ctx.quadraticCurveTo((xa + xb) / 2, cy, xb, yb);
      for (let k = 0; k <= 30; k += 1) {
        const t = k / 30;
        pts.push([xa + (xb - xa) * t, (1 - t) ** 2 * ya + 2 * (1 - t) * t * cy + t * t * yb]);
      }
    } else {
      // the other end is outside the window: a short stub leaning to its side
      const e = xa != null ? j.a : j.b;
      const x = xa != null ? xa : xb;
      const o = xa != null ? j.b : j.a;
      const y0 = yc(e.cn);
      const y1 = Math.max(top + 2, y0 - 22);
      const x1 = x + (o.g > e.g ? 8 : -8);
      ctx.moveTo(x, y0);
      ctx.lineTo(x1, y1);
      pts.push([x, y0], [(x + x1) / 2, (y0 + y1) / 2], [x1, y1]);
    }
    ctx.stroke();
    hits.push({ pts, text });
  });
  shapes.segments.forEach((s) => {
    if (!Number.isFinite(s.cn)) return;
    extents.forEach(([px0, px1, d]) => {
      if (s.g1 < d[0] || s.g0 > d[1]) return;
      const at = (g) => LEFT + px0 + ((g - d[0]) / (d[1] - d[0])) * (px1 - px0);
      const x0 = at(Math.max(s.g0, d[0]));
      const x1 = Math.max(x0 + 1.5, at(Math.min(s.g1, d[1])));
      const yy = yc(s.cn);
      ctx.fillStyle = chromoBins[s.chr]?.color || "#555";
      ctx.fillRect(x0, yy - 3, x1 - x0, 6);
      if (x1 - x0 > 4) {
        ctx.strokeStyle = "rgba(0,0,0,0.6)";
        ctx.lineWidth = 0.7;
        ctx.strokeRect(x0, yy - 3, x1 - x0, 6);
      }
      hits.push({ box: [x0, x1, yy], text: `Segment ${fmtPos({ chr: s.chr, pos: s.start })}-${Math.round(s.end).toLocaleString("en-US")}: CN ${cn(s.cn)}${s.cn > max ? " (above the axis)" : ""}` });
    });
  });
  shapes.loose.forEach((e) => {
    const x = place(e.g);
    if (x == null || e.copies === 0) return;
    const y0 = yc(e.cn);
    const y1 = Math.min(bottom - 8, y0 + 26);
    const x1 = x + (e.right ? 7 : -7);
    ctx.strokeStyle = LOOSE;
    ctx.fillStyle = LOOSE;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x1, y1, 3, 0, 2 * Math.PI);
    ctx.fill();
    hits.push({ pts: [[x, y0], [(x + x1) / 2, (y0 + y1) / 2], [x1, y1]], text: `Loose end ${fmtPos(e)}: CN ${cn(e.copies)}` });
  });
}

const nearest = (hits, x, y) => {
  let best = null;
  let bd = 36;
  hits.forEach((h) => {
    let d = Infinity;
    if (h.box) d = x >= h.box[0] - 2 && x <= h.box[1] + 2 ? (y - h.box[2]) ** 2 + 4 : Infinity;
    else h.pts.forEach(([a, b], i) => {
      const n = h.pts[Math.min(i + 1, h.pts.length - 1)];
      const l = (n[0] - a) ** 2 + (n[1] - b) ** 2;
      const t = l ? Math.max(0, Math.min(1, ((x - a) * (n[0] - a) + (y - b) * (n[1] - b)) / l)) : 0;
      d = Math.min(d, (x - a - t * (n[0] - a)) ** 2 + (y - b - t * (n[1] - b)) ** 2);
    });
    if (d < bd) {
      bd = d;
      best = h;
    }
  });
  return best;
};

/** One cell: genes, shared coverage, graph A and graph B on the same genome and CN axes. */
export default function AbCellTracks({ cellId, name, record, files, layers, shown, domains, chromoBins, width, behind, clade, geneNames, wheelNeedsModifier, onDrag, onWheelZoom, onRemove }) {
  const pt = usePlotTheme();
  const genes = useSelector((s) => s.Genes);
  const ref = useRef(null);
  const hits = useRef([]);
  const drag = useRef(null);
  const [tip, setTip] = useState(null);
  const plotW = Math.max(50, width - LEFT - RIGHT);
  const cov = files?.coverage?.status === "ok" ? files.coverage.data : null;
  const shapes = useMemo(
    () => ({ A: files?.A?.status === "ok" ? graphShapes(files.A.data, chromoBins) : null, B: files?.B?.status === "ok" ? graphShapes(files.B.data, chromoBins) : null }),
    [files?.A, files?.B, chromoBins]
  );
  // the axis always covers both graphs, so hiding one does not rescale the other
  const max = useMemo(() => sharedTop([shapes.A, shapes.B], cov, domains), [shapes, cov, domains]);
  const extents = useMemo(() => domainExtents(domains, plotW, GAP), [domains, plotW]);
  const showGenes = domains.every((d) => d[1] - d[0] <= GENE_SPAN);
  const height = (showGenes ? GENE_H : 0) + COV_H + shown.length * GRAPH_H + AXIS_H;

  useEffect(() => {
    const ctx = setupCanvas(ref.current, width, height);
    if (!ctx) return;
    hits.current = [];
    let y0 = 0;
    const note = (s, y) => {
      ctx.fillStyle = pt.muted;
      ctx.font = fontCss(12);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(s, LEFT + 12, y);
    };
    if (showGenes) {
      const slots = extents.map(([a, b, d]) => ({ window: placesToWindow(chromoBins, d), x0: a, width: b - a })).filter((s) => s.window);
      drawGenes(ctx, slots, genes, chromoBins, LEFT, y0, GENE_H, geneNames);
      y0 += GENE_H;
    }
    const lane = (title, h, fn) => {
      const top = y0 + 4;
      const bottom = y0 + h - 4;
      const y = (v) => bottom - 5 - (Math.max(0, v) / max) * (bottom - top - 5);
      extents.forEach(([a, b]) => {
        ctx.strokeStyle = pt.border;
        ctx.lineWidth = 1;
        ctx.strokeRect(LEFT + a + 0.5, top + 0.5, b - a - 1, bottom - top - 1);
      });
      ctx.font = fontCss(11);
      ctx.textBaseline = "middle";
      ctx.textAlign = "right";
      [0, max / 2, max].forEach((v) => {
        ctx.fillStyle = pt.muted;
        ctx.fillText(`${+v.toFixed(1)}`, LEFT - 5, Math.max(top + 5, Math.min(bottom - 5, y(v))));
        ctx.strokeStyle = pt.grid;
        extents.forEach(([a, b]) => {
          ctx.beginPath();
          ctx.moveTo(LEFT + a + 1, y(v));
          ctx.lineTo(LEFT + b - 1, y(v));
          ctx.stroke();
        });
      });
      ctx.save();
      ctx.beginPath();
      extents.forEach(([a, b]) => ctx.rect(LEFT + a, top, b - a, bottom - top));
      ctx.clip();
      fn(y, top, bottom);
      ctx.restore();
      ctx.font = fontCss(12, 600);
      ctx.textAlign = "left";
      const w = ctx.measureText(title).width;
      ctx.fillStyle = pt.labelBg;
      ctx.fillRect(LEFT + 4, top + 2, w + 6, 16);
      ctx.fillStyle = pt.text;
      ctx.fillText(title, LEFT + 7, top + 10);
      y0 += h;
    };
    lane("Coverage (CN)", COV_H, (y, top, bottom) => {
      if (cov) drawCoverage(ctx, cov, extents, y, pt.textSecondary);
      else note(files?.coverage?.status === "missing" ? "not available (no coverage file for this cell)" : files?.coverage?.status === "error" ? "not available (coverage file not readable)" : "loading coverage", (top + bottom) / 2);
    });
    shown.forEach((k) => {
      const f = files?.[k];
      lane(`${k}: ${layers[k]?.label || k}${k === "B" && record.same ? " (same graph as A)" : ""}${record[k] && Math.abs(record[k].scale - 1) > 0.005 ? ` (its CN scale is ${record[k].scale.toFixed(2)} times that of A; the dots behind it are scaled to match)` : ""}`, GRAPH_H, (y, top, bottom) => {
        const scale = record[k]?.scale ?? 1;
        if (behind && cov) drawCoverage(ctx, cov, extents, (v) => y(v * scale), pt.mode === "light" ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.35)");
        if (shapes[k]) drawGraph(ctx, shapes[k], extents, y, top, bottom, max, chromoBins, hits.current);
        else {
          const why = k === "B" && !record.B ? record.bMissing : !record[k] ? "no graph in the export" : "graph file not readable";
          note(!f && record[k] ? "loading graph" : `not available (${why})`, (top + bottom) / 2);
        }
      });
    });
    // genome axis
    const axis = chromosomeSpans(chromoBins, extents);
    ctx.strokeStyle = pt.separator;
    ctx.lineWidth = 1;
    axis.separators.forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(LEFT + Math.floor(x) + 0.5, showGenes ? GENE_H : 0);
      ctx.lineTo(LEFT + Math.floor(x) + 0.5, y0);
      ctx.stroke();
    });
    ctx.font = fontCss(11);
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    genomicTicks(chromoBins, extents).forEach((t) => {
      ctx.strokeStyle = pt.axis;
      ctx.beginPath();
      ctx.moveTo(LEFT + t.x, y0);
      ctx.lineTo(LEFT + t.x, y0 + 4);
      ctx.stroke();
      ctx.fillStyle = pt.muted;
      ctx.fillText(t.label, LEFT + Math.max(18, Math.min(plotW - 18, t.x)), y0 + 5);
    });
    ctx.fillStyle = pt.text;
    axis.spans.filter((s) => s.x1 - s.x0 >= 16).forEach((s) => ctx.fillText(s.chromosome, LEFT + (s.x0 + s.x1) / 2, y0 + 17));
  }, [width, height, extents, max, cov, shapes, files, shown, layers, record, behind, pt, chromoBins, genes, geneNames, showGenes, plotW]);

  // same gestures as the heat maps (wheel zooms, drag pans, double click zooms in)
  const wheel = useRef(null);
  wheel.current = (e) => {
    if (wheelNeedsModifier && !(e.metaKey || e.ctrlKey || e.altKey)) return;
    e.preventDefault();
    onWheelZoom({ x: e.clientX - ref.current.getBoundingClientRect().left - LEFT, deltaY: e.deltaY, deltaMode: e.deltaMode, pinch: e.ctrlKey }, plotW);
  };
  const bind = useCallback((el) => {
    ref.current = el;
    if (el) el.addEventListener("wheel", (e) => wheel.current(e), { passive: false });
  }, []);
  const dragFn = useRef(null);
  dragFn.current = onDrag;
  useEffect(() => {
    const move = (e) => {
      if (!drag.current) return;
      const dx = e.clientX - drag.current.last;
      drag.current.last = e.clientX;
      if (dx) dragFn.current({ dx, startX: drag.current.start }, plotW);
    };
    const up = () => (drag.current = null);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [plotW]);

  return (
    <div style={{ position: "relative", marginBottom: 14 }} data-ab-cell={cellId}>
      <Space size={8} style={{ marginBottom: 2 }}>
        <Text strong>{name}</Text>
        {clade && <Tag color={clade.color}>{clade.name}</Tag>}
        <Text type="secondary">CN axis 0 to {max}, same for all tracks</Text>
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label="Remove cell" onClick={() => onRemove(cellId)} />
      </Space>
      <canvas
        ref={bind}
        style={{ display: "block", cursor: "grab" }}
        onMouseDown={(e) => {
          if (e.button === 0) drag.current = { last: e.clientX, start: e.clientX - ref.current.getBoundingClientRect().left - LEFT };
        }}
        onDoubleClick={(e) => onWheelZoom({ x: e.clientX - ref.current.getBoundingClientRect().left - LEFT, deltaY: -500, deltaMode: 0 }, plotW)}
        onMouseMove={(e) => {
          const r = ref.current.getBoundingClientRect();
          const x = e.clientX - r.left;
          const y = e.clientY - r.top;
          const h = drag.current ? null : nearest(hits.current, x, y);
          setTip(h ? { x, y, text: h.text } : null);
        }}
        onMouseLeave={() => setTip(null)}
      />
      {tip && (
        <div style={{ position: "absolute", left: Math.min(tip.x + 12, width - 330), top: tip.y + 36, maxWidth: 320, background: pt.raised, color: pt.text, border: `1px solid ${pt.border}`, padding: "3px 7px", fontSize: 12, pointerEvents: "none", zIndex: 5 }}>{tip.text}</div>
      )}
    </div>
  );
}
