import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Alert, Button, Segmented, Select, Space, Switch, Tag, Typography } from "antd";
import { MinusOutlined, PlusOutlined } from "@ant-design/icons";
import usePlotTheme from "../usePlotTheme";
import { fontCss, isDarkLike, TYPE } from "../../../helpers/singleCell/plotTheme";
import { BamFile, fetchReference } from "../../../helpers/singleCell/reads/bamFetch";
import {
  applyIgvFilter,
  BASE_COLORS,
  computeCoverage,
  extentOf,
  groupReads,
  INSERTION_COLOR,
  packReads,
  passesDefaultFilters,
  prepareReads,
  readMismatches,
  readPopupRows,
  sortByBase,
  STRAND_COLORS,
} from "../../../helpers/singleCell/reads/readLayout";

// gOS read viewer, prototype (feature/reads-viewer-proto, dev flag readsproto=1).
// Data: our own BAM / BAI / FASTA range reader (helpers/singleCell/reads). Drawing: one
// canvas per track in gOS plot tokens (light / dark), HTML headers, antd controls.

const { Text } = Typography;
const COV_H = 36;
const ROW_H = { expanded: 10, squished: 4 };
const GROUP_H = 15;
const MAX_ROWS = 120;
const TAG_PALETTE = ["#4c6ef5", "#12b886", "#fab005", "#e64980", "#7950f2", "#15aabf", "#82c91e", "#fd7e14", "#868e96", "#be4bdb"];

let genomeListPromise = null;
const loadGenomeList = () => {
  if (!genomeListPromise) {
    genomeListPromise = axios.get("igvGenomes.json").then((r) => r.data);
    genomeListPromise.catch(() => (genomeListPromise = null));
  }
  return genomeListPromise;
};

const hashColor = (key) => {
  let h = 0;
  `${key}`.split("").forEach((c) => (h = (h * 31 + c.charCodeAt(0)) >>> 0));
  return TAG_PALETTE[h % TAG_PALETTE.length];
};

function useWidth(ref) {
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((es) => setW(Math.max(200, Math.floor(es[0].contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function setupCanvas(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Ruler + reference sequence. view is 1-based inclusive. */
function Ruler({ view, width, refSeq, pt, sortAt }) {
  const ref = useRef(null);
  const mode = isDarkLike(pt.mode) ? "dark" : "light";
  useEffect(() => {
    const ctx = setupCanvas(ref.current, width, 34);
    const bp = width / (view.end - view.start + 1);
    ctx.fillStyle = pt.panel;
    ctx.fillRect(0, 0, width, 34);
    ctx.font = fontCss(TYPE.tick);
    ctx.fillStyle = pt.muted;
    ctx.strokeStyle = pt.axis;
    const span = view.end - view.start + 1;
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((s) => (s * width) / span >= 70) || 10000;
    ctx.textAlign = "center";
    for (let p = Math.ceil(view.start / step) * step; p <= view.end; p += step) {
      const x = (p - view.start + 0.5) * bp;
      ctx.beginPath();
      ctx.moveTo(x, 13);
      ctx.lineTo(x, 17);
      ctx.stroke();
      const label = p.toLocaleString();
      const half = ctx.measureText(label).width / 2;
      ctx.fillText(label, Math.min(width - half, Math.max(half, x)), 10);
    }
    // reference: letters when there is room, colored ticks otherwise
    if (refSeq) {
      for (let p = view.start; p <= view.end; p += 1) {
        const b = refSeq.seq[p - 1 - refSeq.start0];
        if (!b) continue;
        const x = (p - view.start) * bp;
        ctx.fillStyle = BASE_COLORS[mode][b] || pt.faint;
        if (bp >= 8) {
          ctx.font = fontCss(Math.min(12, bp), 600);
          ctx.fillText(b, x + bp / 2, 31);
        } else ctx.fillRect(x, 22, Math.max(1, bp), 10);
      }
    }
    if (sortAt) {
      const x = (sortAt - view.start) * bp;
      ctx.strokeStyle = pt.accent;
      ctx.strokeRect(x + 0.5, 19.5, Math.max(1, bp) - 1, 14);
    }
  }, [view, width, refSeq, pt, sortAt, mode]);
  return <canvas ref={ref} style={{ display: "block" }} />;
}

/** One alignment track: coverage + packed reads, with hover popups. */
function ReadTrack({ track, data, view, width, refSeq, pt, opts, sortAt, onHover, onDrag }) {
  const canvasRef = useRef(null);
  const layoutRef = useRef(null);
  const [hoverKey, setHoverKey] = useState(null);
  const mode = isDarkLike(pt.mode) ? "dark" : "light";

  const layout = useMemo(() => {
    if (!data?.reads) return null;
    let reads = applyIgvFilter(data.reads, track.filter);
    reads = prepareReads(reads.filter(passesDefaultFilters));
    const pos0 = sortAt != null ? sortAt - 1 : null;
    const refBase = pos0 != null && refSeq ? refSeq.seq[pos0 - refSeq.start0] : null;
    const groups = groupReads(reads, opts.groupBy).map((g) => {
      const sorted = pos0 != null ? sortByBase(g.reads, pos0, refBase) : g.reads;
      return { key: g.key, n: g.reads.length, rows: packReads(sorted, { pos: pos0, softClips: opts.softClips }) };
    });
    const cov = computeCoverage(reads, refSeq?.seq, refSeq?.start0 ?? 0, view.start - 1, view.end);
    const mm = new Map(reads.map((r) => [r, refSeq ? readMismatches(r, refSeq.seq, refSeq.start0, { softClips: opts.softClips }) : []]));
    return { reads, groups, cov, mm };
  }, [data, track, refSeq, opts.groupBy, opts.softClips, sortAt, view.start, view.end]);

  const rowH = ROW_H[opts.display];
  const nRows = layout ? layout.groups.reduce((a, g) => a + Math.min(MAX_ROWS, g.rows.length), 0) : 0;
  const height = COV_H + 6 + (layout ? layout.groups.length * (opts.groupBy ? GROUP_H : 0) + nRows * rowH : 40) + 4;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = setupCanvas(canvas, width, height);
    ctx.fillStyle = pt.panel;
    ctx.fillRect(0, 0, width, height);
    if (!layout) return;
    const bp = width / (view.end - view.start + 1);
    const x = (pos0) => (pos0 - (view.start - 1)) * bp;
    const bases = BASE_COLORS[mode];

    // coverage
    const maxCov = Math.max(1, ...layout.cov.map((c) => c.total));
    layout.cov.forEach((c) => {
      if (!c.total) return;
      const h = (c.total / maxCov) * (COV_H - 4);
      const x0 = x(c.pos);
      const w = Math.max(1, bp - (bp > 3 ? 1 : 0));
      if (c.alt) {
        let y = COV_H;
        ["A", "C", "G", "T", "N"].forEach((b) => {
          if (!c[b]) return;
          const hh = (c[b] / c.total) * h;
          ctx.fillStyle = b === c.refBase ? pt.faint : bases[b];
          ctx.fillRect(x0, y - hh, w, hh);
          y -= hh;
        });
      } else {
        ctx.fillStyle = pt.faint;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x0, COV_H - h, w, h);
        ctx.globalAlpha = 1;
      }
    });
    ctx.fillStyle = pt.muted;
    ctx.font = fontCss(TYPE.micro);
    ctx.textAlign = "left";
    ctx.fillText(`0–${maxCov}`, 3, 10);
    ctx.strokeStyle = pt.grid;
    ctx.beginPath();
    ctx.moveTo(0, COV_H + 2.5);
    ctx.lineTo(width, COV_H + 2.5);
    ctx.stroke();

    // reads
    const hits = [];
    let y = COV_H + 6;
    layout.groups.forEach((g) => {
      if (opts.groupBy) {
        ctx.fillStyle = pt.band;
        ctx.fillRect(0, y, width, GROUP_H - 2);
        ctx.fillStyle = pt.textSecondary;
        ctx.font = fontCss(TYPE.micro, 600);
        ctx.fillText(`${g.key || "all"} · ${g.n} reads${g.rows.length > MAX_ROWS ? ` · first ${MAX_ROWS} rows` : ""}`, 4, y + 10);
        y += GROUP_H;
      }
      g.rows.slice(0, MAX_ROWS).forEach((row) => {
        const h = Math.max(2, rowH - (opts.display === "expanded" ? 2 : 1));
        row.forEach((r) => {
          const [es, ee] = extentOf(r, opts.softClips);
          if (ee < view.start - 1 || es > view.end) return;
          const seg = r.segments;
          const fill =
            opts.colorBy === "strand" ? STRAND_COLORS[mode][r.strand] : opts.colorBy.startsWith("tag:") ? hashColor(r.tags[opts.colorBy.slice(4)] ?? "") : STRAND_COLORS[mode].none;
          const key = `${r.name}|${r.flag}|${r.start}`;
          ctx.globalAlpha = r.mapq === 0 ? 0.35 : 1;
          // soft clips: same color, faded
          if (opts.softClips) {
            [seg.clipLeft, seg.clipRight].forEach((cl) => {
              if (!cl) return;
              ctx.globalAlpha = 0.3;
              ctx.fillStyle = fill;
              ctx.fillRect(x(cl.refStart), y, cl.len * bp, h);
            });
            ctx.globalAlpha = r.mapq === 0 ? 0.35 : 1;
          }
          ctx.fillStyle = fill;
          seg.blocks.forEach((bl) => ctx.fillRect(x(bl.refStart), y, bl.len * bp, h));
          // deletions and splice gaps: a thin line through the middle
          ctx.fillStyle = pt.textSecondary;
          seg.dels.forEach((d) => ctx.fillRect(x(d.refStart), y + h / 2 - 0.5, d.len * bp, 1));
          ctx.fillStyle = pt.faint;
          seg.gaps.forEach((d) => ctx.fillRect(x(d.refStart), y + h / 2 - 0.5, d.len * bp, 1));
          // strand arrowhead
          if (opts.display === "expanded" && bp * (r.end - r.start) > 12) {
            ctx.fillStyle = fill;
            ctx.beginPath();
            if (r.strand === "+") {
              const xe = x(r.end);
              ctx.moveTo(xe, y);
              ctx.lineTo(xe + 4, y + h / 2);
              ctx.lineTo(xe, y + h);
            } else {
              const xs = x(r.start);
              ctx.moveTo(xs, y);
              ctx.lineTo(xs - 4, y + h / 2);
              ctx.lineTo(xs, y + h);
            }
            ctx.fill();
          }
          // mismatches (base quality as opacity)
          (layout.mm.get(r) || []).forEach((m) => {
            const q = m.qual == null ? 30 : m.qual;
            ctx.globalAlpha = (m.clipped ? 0.6 : 1) * (q < 5 ? 0.25 : q < 20 ? 0.25 + ((q - 5) / 15) * 0.75 : 1);
            ctx.fillStyle = bases[m.base] || bases.N;
            ctx.fillRect(x(m.pos), y, Math.max(1, bp), h);
            if (bp >= 9 && h >= 8) {
              ctx.globalAlpha = 1;
              ctx.fillStyle = "#ffffff";
              ctx.font = fontCss(Math.min(9, h), 700);
              ctx.textAlign = "center";
              ctx.fillText(m.base, x(m.pos) + bp / 2, y + h - 1);
              ctx.textAlign = "left";
            }
          });
          ctx.globalAlpha = 1;
          // insertions: a violet I-bar at the junction
          ctx.fillStyle = INSERTION_COLOR[mode];
          seg.ins.forEach((i) => {
            const xi = x(i.refPos);
            ctx.fillRect(xi - 1, y - 1, 2, h + 2);
            if (bp >= 4) {
              ctx.fillRect(xi - 2, y - 1, 4, 1);
              ctx.fillRect(xi - 2, y + h, 4, 1);
            }
          });
          // split reads (SA tag): accent notch on the clipped end
          if (r.tags.SA) {
            ctx.fillStyle = pt.magenta;
            const left = seg.clipLeft && (!seg.clipRight || seg.clipLeft.len >= seg.clipRight.len);
            const xm = left ? x(r.start) : x(r.end);
            ctx.fillRect(xm - 1.5, y - 1, 3, h + 2);
          }
          if (key === hoverKey) {
            ctx.strokeStyle = pt.hover;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x(es) + 0.5, y - 0.5, (ee - es) * bp - 1, h + 1);
            ctx.lineWidth = 1;
          }
          hits.push({ r, key, x0: x(es), x1: x(ee), y0: y, y1: y + rowH });
        });
        y += rowH;
      });
    });
    // center guide
    if (sortAt != null) {
      ctx.strokeStyle = pt.accent;
      ctx.globalAlpha = 0.6;
      const xc = x(sortAt - 1);
      ctx.beginPath();
      ctx.moveTo(xc + 0.5, 0);
      ctx.lineTo(xc + 0.5, height);
      ctx.moveTo(xc + Math.max(1, bp) - 0.5, 0);
      ctx.lineTo(xc + Math.max(1, bp) - 0.5, height);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    layoutRef.current = { hits, bp };
  }, [layout, width, height, view, pt, mode, opts, rowH, sortAt, hoverKey]);

  const dragRef = useRef(null);
  const onMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    if (dragRef.current) {
      onDrag(mx - dragRef.current);
      dragRef.current = mx;
      return;
    }
    const L = layoutRef.current;
    const hit = L && L.hits.find((h) => mx >= h.x0 && mx <= h.x1 && my >= h.y0 && my < h.y1);
    setHoverKey(hit ? hit.key : null);
    const pos0 = Math.floor(view.start - 1 + mx / (L ? L.bp : 1));
    onHover(hit ? { read: hit.r, pos0, clientX: e.clientX, clientY: e.clientY } : null);
  };
  return (
    <canvas
      ref={canvasRef}
      style={{ display: "block", cursor: dragRef.current ? "grabbing" : "default" }}
      onMouseMove={onMove}
      onMouseDown={(e) => {
        dragRef.current = e.clientX - canvasRef.current.getBoundingClientRect().left;
      }}
      onMouseUp={() => (dragRef.current = null)}
      onMouseLeave={() => {
        dragRef.current = null;
        setHoverKey(null);
        onHover(null);
      }}
    />
  );
}

/**
 * Props: tracks = igv.js-style configs ({ id, name, url, indexURL, filter? }); locus "chr:start-end";
 * sortAt = 1-based site (center guide + alt-first sort); reference = genome id in igvGenomes.json.
 */
export default function GosReadsView({ tracks, locus, sortAt = null, reference = "hg38" }) {
  const pt = usePlotTheme();
  const wrapRef = useRef(null);
  const width = useWidth(wrapRef);
  const initial = useMemo(() => {
    const m = /^([^:]+):(\d+)-(\d+)/.exec(`${locus || ""}`.split(" ")[0].replace(/,/g, ""));
    return m ? { chr: m[1], start: +m[2], end: +m[3] } : null;
  }, [locus]);
  const [view, setView] = useState(initial);
  useEffect(() => setView(initial), [initial]);
  const [loaded, setLoaded] = useState(null); // { chr, start, end } window the data covers
  const [data, setData] = useState({});
  const [refSeq, setRefSeq] = useState(null);
  const [hover, setHover] = useState(null);
  // soft clips off unless a track asks for them (igv.js default; PTA reads carry long clips)
  const [opts, setOpts] = useState(() => ({ colorBy: "strand", groupBy: null, display: "expanded", softClips: (tracks || []).some((t) => t.showSoftClips) }));
  const trackKey = (tracks || []).map((t) => t.url).join("|");

  // load a window 3x the view; reload when the view leaves it
  useEffect(() => {
    if (!view) return;
    if (loaded && loaded.chr === view.chr && view.start >= loaded.start && view.end <= loaded.end && loaded.key === trackKey) return;
    const span = view.end - view.start + 1;
    const win = { chr: view.chr, start: Math.max(1, view.start - span), end: view.end + span, key: trackKey };
    setLoaded(win);
    let cancelled = false;
    (tracks || []).forEach((t) => {
      setData((d) => ({ ...d, [t.id]: { ...(d[t.id] || {}), loading: true } }));
      BamFile.open(t.url, t.indexURL)
        .fetch(win.chr, win.start, win.end)
        .then((reads) => !cancelled && setData((d) => ({ ...d, [t.id]: { reads, loading: false } })))
        .catch((e) => !cancelled && setData((d) => ({ ...d, [t.id]: { error: e.message || `${e}`, loading: false } })));
    });
    loadGenomeList()
      .then((list) => {
        const g = (list || []).find((x) => x.id === reference);
        if (!g?.fastaURL) throw new Error(`no FASTA for ${reference}`);
        return fetchReference(g.fastaURL, g.indexURL, win.chr, win.start, win.end);
      })
      .then((seq) => !cancelled && setRefSeq(seq ? { start0: win.start - 1, seq } : null))
      .catch(() => !cancelled && setRefSeq(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, trackKey, reference]);

  if (!view) return <Alert type="info" showIcon message="No locus" />;
  const span = view.end - view.start + 1;
  const zoom = (f) => {
    const c = (view.start + view.end) / 2;
    const half = Math.max(10, Math.round((span * f) / 2));
    setView({ ...view, start: Math.max(1, Math.round(c - half)), end: Math.round(c + half) });
  };
  const pan = (dx) => {
    const d = Math.round(-dx / (width / span));
    if (d) setView((v) => ({ ...v, start: Math.max(1, v.start + d), end: v.end + d }));
  };
  const tagOptions = [{ value: "strand", label: "strand" }, { value: "tag:RG", label: "read group (cell)" }, { value: "none", label: "none" }];

  return (
    <div ref={wrapRef} className="sc-gos-reads" style={{ position: "relative", minWidth: 0 }}>
      <Space wrap size={[10, 4]} style={{ marginBottom: 6 }}>
        <Text strong style={{ fontSize: TYPE.label }}>
          {view.chr}:{view.start.toLocaleString()}-{view.end.toLocaleString()}
        </Text>
        <Text type="secondary" style={{ fontSize: TYPE.tick }}>
          {span.toLocaleString()} bp
        </Text>
        <Button size="small" icon={<MinusOutlined />} onClick={() => zoom(2)} aria-label="zoom out" />
        <Button size="small" icon={<PlusOutlined />} onClick={() => zoom(0.5)} aria-label="zoom in" />
        <Segmented size="small" value={opts.display} onChange={(v) => setOpts({ ...opts, display: v })} options={["expanded", "squished"]} />
        <Space size={4}>
          <Text type="secondary" style={{ fontSize: TYPE.tick }}>color</Text>
          <Select size="small" style={{ width: 130 }} value={opts.colorBy} onChange={(v) => setOpts({ ...opts, colorBy: v })} options={tagOptions} />
        </Space>
        <Space size={4}>
          <Text type="secondary" style={{ fontSize: TYPE.tick }}>group</Text>
          <Select
            size="small"
            style={{ width: 130 }}
            value={opts.groupBy || "none"}
            onChange={(v) => setOpts({ ...opts, groupBy: v === "none" ? null : v })}
            options={[{ value: "none", label: "none" }, { value: "strand", label: "strand" }, { value: "tag:RG", label: "read group (cell)" }, { value: "split", label: "split reads" }]}
          />
        </Space>
        <Space size={4}>
          <Switch size="small" checked={opts.softClips} onChange={(v) => setOpts({ ...opts, softClips: v })} />
          <Text type="secondary" style={{ fontSize: TYPE.tick }}>soft clips</Text>
        </Space>
      </Space>
      <Ruler view={view} width={width} refSeq={refSeq} pt={pt} sortAt={sortAt} />
      {(tracks || []).map((t) => {
        const d = data[t.id] || {};
        const n = d.reads ? applyIgvFilter(d.reads, t.filter).filter((r) => passesDefaultFilters(r) && r.end >= view.start && r.start < view.end).length : null;
        return (
          <div key={t.id} style={{ borderTop: `1px solid ${pt.borderSoft}`, paddingTop: 4, marginTop: 4 }}>
            <Space size={6} style={{ marginBottom: 2 }}>
              <Text style={{ fontSize: TYPE.label, fontWeight: 600, color: pt.text }}>{t.name}</Text>
              {n != null && <Tag style={{ fontSize: TYPE.micro, lineHeight: "16px", marginInlineEnd: 0 }}>{n} reads</Tag>}
              {d.loading && <Text type="secondary" style={{ fontSize: TYPE.tick }}>loading…</Text>}
            </Space>
            {d.error ? (
              <Alert type="warning" showIcon message={`not available (${d.error})`} />
            ) : (
              <ReadTrack track={t} data={d} view={view} width={width} refSeq={refSeq} pt={pt} opts={opts} sortAt={sortAt} onHover={setHover} onDrag={pan} />
            )}
          </div>
        );
      })}
      {!refSeq && <Text type="secondary" style={{ fontSize: TYPE.tick }}>reference not loaded: mismatches not shown</Text>}
      {hover && (
        <div
          style={{
            position: "fixed",
            left: Math.min(hover.clientX + 14, window.innerWidth - 380),
            top: Math.min(hover.clientY + 14, window.innerHeight - 260),
            zIndex: 2000,
            maxWidth: 360,
            background: pt.raised,
            color: pt.text,
            border: `1px solid ${pt.border}`,
            borderRadius: 6,
            boxShadow: "0 6px 16px rgba(0,0,0,0.12)",
            padding: "6px 10px",
            fontSize: TYPE.tick,
            pointerEvents: "none",
          }}
        >
          <table style={{ borderCollapse: "collapse" }}>
            <tbody>
              {readPopupRows(hover.read, { refName: hover.read.refName || ((id) => `${id}`), pos: hover.pos0 }).slice(0, 18).map(([k, v], i) => (
                <tr key={`${k}${i}`}>
                  <td style={{ color: pt.muted, paddingRight: 8, verticalAlign: "top", whiteSpace: "nowrap" }}>{k}</td>
                  <td style={{ wordBreak: "break-all" }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
