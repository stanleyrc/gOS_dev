import React, { useEffect, useRef } from "react";
import usePlotTheme from "./usePlotTheme";
import { stemColor } from "../../helpers/singleCell/cladesFinal";

export const ICICLE_COL = 7; // px per level column
export const LINEAGE_COL = 9; // px per lineage column
export const ICICLE_GAP = 4; // px between the level columns and the lineage columns
const LINEAGE_COLORS = ["#d62728", "#2ca02c", "#9467bd", "#ff7f0e", "#17becf", "#8c564b", "#e377c2", "#bcbd22"];

export const lineageColor = (k) => LINEAGE_COLORS[k % LINEAGE_COLORS.length];

/** Total width of the icicle block (levels, gap, lineages). */
export function icicleWidth(model, showLineages) {
  if (!model) return 0;
  const nl = showLineages ? model.lineages.length : 0;
  return model.levels * ICICLE_COL + (nl ? ICICLE_GAP + nl * LINEAGE_COL : 0);
}

/**
 * The final clades as an icicle aligned with the tree rows: one column per level (fill = stem SNVs of the clade the
 * cell is in at that level; blank past its deepest clade or below the minimum stem), then one column per lineage
 * (hatched = not monophyletic on the paper tree). Hover / click report { kind: "clade", clade } or { kind: "lineage", lineage }.
 */
export default function CladeIcicleCanvas({ model, nRows, height, pixelRatio = 1, showLineages = true, selectedId = null, onHover, onClick }) {
  const ref = useRef(null);
  const pt = usePlotTheme();
  const width = icicleWidth(model, showLineages);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !model || !nRows) return;
    canvas.width = Math.floor(width * pixelRatio);
    canvas.height = Math.floor(height * pixelRatio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const rowH = height / nRows;
    for (let L = 1; L <= model.levels; L += 1) {
      const x = (L - 1) * ICICLE_COL;
      let start = 0;
      let cur = model.cladeAt(0, L);
      const flush = (end) => {
        if (cur) {
          const y0 = start * rowH;
          const h = (end - start) * rowH;
          ctx.fillStyle = stemColor(cur.stem_snvs) || pt.grid;
          ctx.fillRect(x, y0, ICICLE_COL - 1, h);
          if (h >= 3) {
            ctx.fillStyle = pt.panel;
            ctx.fillRect(x, y0, ICICLE_COL - 1, Math.min(1, h / 3));
          }
          if (cur.id === selectedId) {
            ctx.strokeStyle = pt.select;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x + 0.75, y0 + 0.75, ICICLE_COL - 2.5, Math.max(1, h - 1.5));
          }
        }
      };
      for (let r = 1; r <= nRows; r += 1) {
        const c = r < nRows ? model.cladeAt(r, L) : undefined;
        if (r === nRows || c !== cur) {
          flush(r);
          start = r;
          cur = c;
        }
      }
    }
    if (showLineages && model.lineages.length) {
      const x0 = model.levels * ICICLE_COL + ICICLE_GAP;
      model.lineages.forEach((l, k) => {
        const x = x0 + k * LINEAGE_COL;
        ctx.fillStyle = pt.grid;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(x + LINEAGE_COL / 2 - 0.5, 0, 1, height);
        ctx.globalAlpha = 1;
        const color = lineageColor(k);
        for (let r = 0; r < nRows; r += 1) {
          if (!model.lineageAt(r, k)) continue;
          const y = r * rowH;
          const h = Math.max(1, rowH);
          ctx.fillStyle = color;
          if (l.monophyletic === false) {
            // hatched: not monophyletic on the paper tree
            for (let dx = 0; dx < LINEAGE_COL - 1; dx += 3) ctx.fillRect(x + dx, y, 1.5, h);
          } else {
            ctx.fillRect(x, y, LINEAGE_COL - 1, h);
          }
        }
      });
    }
  }, [model, nRows, height, width, pixelRatio, showLineages, selectedId, pt]);

  const hit = (event) => {
    const canvas = ref.current;
    if (!canvas || !model) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const row = Math.floor(((event.clientY - rect.top) / height) * nRows);
    if (row < 0 || row >= nRows) return null;
    const L = Math.floor(x / ICICLE_COL) + 1;
    if (L >= 1 && L <= model.levels) {
      const clade = model.cladeAt(row, L);
      return clade ? { kind: "clade", clade, row } : { kind: "none", row };
    }
    const k = Math.floor((x - model.levels * ICICLE_COL - ICICLE_GAP) / LINEAGE_COL);
    if (showLineages && k >= 0 && k < model.lineages.length) return { kind: "lineage", lineage: model.lineages[k], index: k, row, member: model.lineageAt(row, k) };
    return { kind: "none", row };
  };

  if (!model || !width) return null;
  return (
    <canvas
      ref={ref}
      aria-label="Final clades icicle"
      style={{ display: "block", width, height, flex: "none", cursor: "pointer" }}
      onMouseMove={(e) => onHover && onHover(hit(e), e)}
      onMouseLeave={() => onHover && onHover(null)}
      onClick={(e) => {
        const h = hit(e);
        if (h && onClick) onClick(h, e);
      }}
    />
  );
}
