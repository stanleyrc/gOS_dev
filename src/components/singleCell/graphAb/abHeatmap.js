import React from "react";
import HeatmapCanvas from "../heatmapCanvas";

export const AXIS_H = 38;
export const TITLE_H = 22;

/** One CN (or difference) heat map with its title and genome axis; rows, window and columns come from the parent. */
export default function AbHeatmap({ id, title, width, height, nRows, cols, colorAt, axis, ticks, selected, pixelRatio, wheelNeedsModifier, marks, onHover, onLeave, onClick, onDrag, onWheelZoom, onChromosome }) {
  return (
    <div style={{ width }} data-ab-heatmap={id}>
      <div style={{ height: TITLE_H, fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={title}>
        {title}
      </div>
      <div style={{ position: "relative", overflow: "hidden", width, height }}>
        <HeatmapCanvas
          width={width}
          height={height}
          nRows={nRows}
          cols={cols}
          colorAt={colorAt}
          separators={axis.separators}
          highlightRows={selected}
          pixelRatio={pixelRatio}
          wheelNeedsModifier={wheelNeedsModifier}
          onHover={(hit) => onHover(id, hit)}
          onLeave={onLeave}
          onClick={onClick}
          onDrag={(d) => onDrag(d, width)}
          onDoubleClick={({ x }) => onWheelZoom({ x, deltaY: -500, deltaMode: 0 }, width)}
          onWheelZoom={(e) => onWheelZoom(e, width)}
        />
        {marks.map((m) => (
          <div key={m.name} style={{ position: "absolute", left: m.x0, width: Math.max(1, m.x1 - m.x0), top: 0, height, borderLeft: "1px solid #531dab", borderRight: m.x1 - m.x0 > 3 ? "1px solid #531dab" : 0, pointerEvents: "none" }}>
            <span style={{ position: "absolute", top: 1, left: 2, fontSize: 11, color: "#531dab", background: "rgba(255,255,255,0.85)", padding: "0 2px" }}>{m.name}</span>
          </div>
        ))}
      </div>
      <div className="sc-axis" style={{ width, height: AXIS_H, position: "relative" }}>
        {ticks.map((t, k) => (
          <span key={`t${k}`} className="sc-axis-tick" style={{ left: t.x, top: 0 }}>{t.label}</span>
        ))}
        {axis.spans.filter((s) => s.x1 - s.x0 >= 14).map((s) => (
          <span key={`${s.chromosome}-${s.x0}`} className="sc-axis-label sc-axis-link" style={{ left: s.x0, width: s.x1 - s.x0, top: ticks.length ? 17 : 2 }} title={`Zoom to chromosome ${s.chromosome}`} onClick={() => onChromosome(s.chromosome)}>
            {s.chromosome}
          </span>
        ))}
      </div>
    </div>
  );
}
