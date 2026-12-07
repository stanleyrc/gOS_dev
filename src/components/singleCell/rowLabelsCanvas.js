import React, { useEffect, useRef } from "react";

/**
 * Row names of the CN heatmap (rows without a tree, e.g. graph-picker reports): one label per row when rows are at
 * least 7 px tall, else the label of each band of rows (e.g. the group) centred on the band. Hover reports the row.
 * labels: string per row; bands: [{ value, start, end }] for short rows; colorOf(band value) for a small swatch.
 */
export default function RowLabelsCanvas({ labels, bands = [], width, height, nRows, pixelRatio = 1, colorOf = null, onHover, onLeave, onClick }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext && canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const rowH = height / Math.max(1, nRows);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    if (rowH >= 7) {
      ctx.font = `${Math.max(8, Math.min(12, Math.floor(rowH - 1)))}px system-ui, sans-serif`;
      ctx.fillStyle = "#333";
      labels.forEach((s, k) => {
        let text = `${s ?? ""}`;
        while (text.length > 3 && ctx.measureText(text).width > width - 4) text = `${text.slice(0, -2)}…`;
        ctx.fillText(text, width - 3, (k + 0.5) * rowH);
      });
      return;
    }
    ctx.font = "10px system-ui, sans-serif";
    // every band is labelled, also one-row bands (e.g. the bulk graph or the all-cells pseudobulk), unless the label
    // would overlap the previous one
    let lastY = -Infinity;
    bands.forEach((b) => {
      const y0 = b.start * rowH;
      const h = (b.end - b.start + 1) * rowH;
      if (colorOf) {
        ctx.fillStyle = colorOf(b.value) || "#bbb";
        ctx.fillRect(width - 3, y0, 3, Math.max(1, h - 0.5));
      }
      const yMid = Math.max(y0 + h / 2, 5);
      if (yMid - lastY < 10) return;
      lastY = yMid;
      ctx.fillStyle = "#333";
      let text = `${b.value ?? ""} (${b.end - b.start + 1})`;
      while (text.length > 3 && ctx.measureText(text).width > width - 8) text = `${text.slice(0, -2)}…`;
      ctx.fillText(text, width - 6, yMid);
    });
  }, [labels, bands, width, height, nRows, pixelRatio, colorOf]);
  const rowAt = (event) => {
    const r = event.currentTarget.getBoundingClientRect();
    const k = Math.floor(((event.clientY - r.top) / Math.max(1, r.height)) * nRows);
    return k >= 0 && k < nRows ? k : null;
  };
  return (
    <canvas
      ref={ref}
      data-testid="heatmap-row-labels"
      style={{ display: "block", flex: "none", cursor: onClick ? "pointer" : "default" }}
      onMouseMove={(e) => {
        const k = rowAt(e);
        if (k != null && onHover) onHover({ row: k }, e);
      }}
      onMouseLeave={onLeave}
      onClick={(e) => {
        const k = rowAt(e);
        if (k != null && onClick) onClick({ row: k, col: -1 }, e);
      }}
    />
  );
}
