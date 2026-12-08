import React, { useEffect, useMemo, useRef, useState } from "react";
import { Space, Switch, Typography } from "antd";
import { loadGroupAtacIndex } from "../groupAtacTracks";
import { openBigWig } from "../../../helpers/singleCell/trackBrowser/bigwig";
import { rangeReader } from "../../../helpers/singleCell/trackBrowser/rangeFetch";
import { atacBars, robustMax, slotRegion } from "../../../helpers/singleCell/trackBrowser/atacRows";
import { setupCanvas } from "./draw";

const { Text } = Typography;
const ROW_H = 40;
const MAX_GROUPS = 16;
const bwCache = new Map();
const bigWigOf = (url) => {
  if (!bwCache.has(url)) {
    const p = openBigWig(rangeReader(url));
    p.catch(() => bwCache.delete(url));
    bwCache.set(url, p);
  }
  return bwCache.get(url);
};

function AtacRow({ label, sub, bars, width, leftW, gapX, slots, color = "#2b7a4b" }) {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = setupCanvas(ref.current, width - leftW, ROW_H);
    if (!ctx) return;
    const max = robustMax(bars.flat());
    ctx.fillStyle = color;
    slots.forEach((s, k) => {
      (bars[k] || []).forEach((b) => {
        const h = Math.min(1, b.v / max) * (ROW_H - 4);
        ctx.fillRect(gapX + s.x0 + b.px, ROW_H - 2 - h, Math.max(1, b.w), Math.max(0.5, h));
      });
    });
    ctx.fillStyle = "#777";
    ctx.font = "10px sans-serif";
    ctx.fillText(`max ${max.toPrecision(3)}`, 2, 10);
  }, [bars, width, leftW, gapX, slots, color]);
  return (
    <div style={{ position: "relative", height: ROW_H, borderBottom: "1px solid #eee" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: leftW - 4, height: ROW_H, overflow: "hidden", borderLeft: `6px solid ${color}`, paddingLeft: 6, fontSize: 11, lineHeight: "14px" }}>
        <div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
        <div style={{ color: "#777" }}>{sub}</div>
      </div>
      <canvas ref={ref} style={{ position: "absolute", left: leftW, top: 0, display: "block" }} />
    </div>
  );
}

/**
 * ATAC (accessibility) of the report's groups (atac_groups.json, brief 94) as rows of the track browser, read from each
 * group's bigWig for the shown windows at the zoom level for their width and drawn on the browser's slots (same x as
 * the CN tiles, junctions and reads). Nothing is drawn when the report has no ATAC.
 */
export default function AtacTrackRows({ dataset, report, slots, width, leftW, gapX }) {
  const [index, setIndex] = useState(undefined);
  const [show, setShow] = useState(true);
  const [rows, setRows] = useState({ status: "idle", list: [] });
  useEffect(() => {
    let alive = true;
    loadGroupAtacIndex(dataset, report).then((ix) => alive && setIndex(ix || null));
    return () => {
      alive = false;
    };
  }, [dataset, report]);
  const groups = useMemo(() => Object.entries(index?.groups || {}).filter(([, e]) => e?.bigwig).slice(0, MAX_GROUPS), [index]);
  const slotsKey = (slots || []).map((s) => `${s.window.chrom}:${Math.round(s.window.start)}-${Math.round(s.window.end)}:${Math.round(s.width)}`).join("|");
  useEffect(() => {
    if (!show || !groups.length || !slots?.length) return undefined;
    let alive = true;
    setRows((r) => ({ ...r, status: "loading" }));
    const timer = setTimeout(async () => {
      try {
        const list = await Promise.all(
          groups.map(async ([gid, e]) => {
            const bw = await bigWigOf(`${dataset.dataPath}${e.bigwig}`);
            const bars = [];
            for (let k = 0; k < slots.length; k += 1) {
              const r = slotRegion(slots[k]);
              const res = await bw.readRegion(r.chrom, r.start, r.end, { bpPerPixel: r.bpPerPixel }); // eslint-disable-line no-await-in-loop
              bars.push(atacBars(res.values, slots[k]));
            }
            return { gid, e, bars };
          })
        );
        if (alive) setRows({ status: "ok", list });
      } catch (error) {
        if (alive) setRows({ status: "error", list: [], error });
      }
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, groups, slotsKey, dataset]);
  if (!index || !groups.length) return null;
  return (
    <div data-tb-atac style={{ marginTop: 6 }}>
      <Space size={8} wrap>
        <Switch size="small" checked={show} onChange={setShow} />
        <Text strong>ATAC</Text>
        <Text type="secondary">{`${groups.length} group pools (bigWig signal, best zoom for the width; each row its own 99th-percentile scale)${index.citation ? ` · ${index.citation}` : ""}`}</Text>
        {show && rows.status === "loading" && <Text type="secondary">reading…</Text>}
        {show && rows.status === "error" && <Text type="danger">{`ATAC not available (${rows.error?.message || "read error"})`}</Text>}
      </Space>
      {show && rows.status === "ok" && rows.list.map(({ gid, e, bars }) => (
        <AtacRow key={gid} label={gid} sub={[e.n_cells != null ? `${e.n_cells} cells` : null, e.pool].filter(Boolean).join(" · ")} bars={bars} width={width} leftW={leftW} gapX={gapX} slots={slots} />
      ))}
    </div>
  );
}
