import React, { useMemo } from "react";
import { useSelector } from "react-redux";
import { Select, Space, Typography } from "antd";
import HeatmapCanvas from "../heatmapCanvas";
import StripLabels, { stripLabelFont, stripLabelHeight } from "../stripLabels";
import { annotationOptionsOf } from "../cellHeatmapPanel";
import useCfFieldColors from "../useCfFieldColors";
import usePlotTheme from "../usePlotTheme";
import { PLOIDY_TRACK, barPixels, modalPloidy, ploidyAxisMax, ploidyBarFraction, ploidyDeviation, ploidyDeviationColor } from "../../../helpers/singleCell/ploidyBars";
import { BAR_PLOIDY, stripColumns } from "../../../helpers/singleCell/graphAb";
import { annotationColors, hexToRgb, packRGBA } from "../../../helpers/singleCell/matrix";
import { fieldLabel } from "../../../helpers/singleCell/fieldLabels";
import { themePalette } from "../../../helpers/singleCell/themes";
import { AXIS_H } from "./abHeatmap";

const { Text } = Typography;
const COL = 12; // px of one annotation strip; a ploidy bar takes three

/**
 * The annotation strips of the Single-Cell phylogeny for the rows of the Graph A/B heat maps, with one ploidy bar per
 * graph (from graph_ab.json; both on one axis and colored by the distance to the tumor's usual ploidy in graph A).
 */
export function useAbStrips({ rows, bars, cellById, cells }) {
  const layoutTheme = useSelector((s) => s.SingleCell.layout.theme);
  const cloneColors = useSelector((s) => s.SingleCell.cloneColors);
  const cfColors = useCfFieldColors();
  // "region" and "Region" hold the same region under two names: one entry per display name
  const options = useMemo(() => ["clone_id", ...annotationOptionsOf(cells)].filter((f, i, all) => all.findIndex((g) => fieldLabel(g) === fieldLabel(f)) === i), [cells]);
  const shown = useMemo(() => bars.filter((b) => BAR_PLOIDY[b] || options.includes(b)), [bars, options]);
  const modal = useMemo(() => modalPloidy(rows.map((r) => ({ ploidy: r.A?.ploidy, normal: r.normal }))), [rows]);
  const max = useMemo(() => ploidyAxisMax(rows.flatMap((r) => [{ ploidy: r.A?.ploidy }, { ploidy: r.B?.ploidy }]), modal), [rows, modal]);
  const levels = useMemo(
    () =>
      Object.fromEntries(
        shown.filter((f) => !BAR_PLOIDY[f]).map((f) => [f, f === "clone_id" ? cloneColors : cfColors(f) || annotationColors(rows.map((r) => cellById.get(r.id)?.[f]).filter((v) => v != null && v !== ""), themePalette(layoutTheme))])
      ),
    [shown, cloneColors, cfColors, rows, cellById, layoutTheme]
  );
  const labels = shown.flatMap((f) => (BAR_PLOIDY[f] ? [`Ploidy ${BAR_PLOIDY[f]}`, "", ""] : [f === "clone_id" ? "Clade" : fieldLabel(f)]));
  const labelHeight = labels.length ? stripLabelHeight(labels, stripLabelFont(COL)) : 0;
  return { options, shown, modal, max, levels, labels, labelHeight, width: labels.length * COL };
}

export function AbStrips({ strips, rows, cellById, height, pixelRatio, onHover, onLeave, onClick }) {
  const pt = usePlotTheme();
  const { shown, modal, max, levels, labels, labelHeight, width } = strips;
  const { cols, colorAt } = useMemo(() => {
    const blank = packRGBA(hexToRgb(pt.panelAlt));
    const track = packRGBA(hexToRgb(PLOIDY_TRACK));
    const spans = stripColumns(shown, COL * pixelRatio, Math.floor(width * pixelRatio));
    return {
      cols: (r) => {
        const out = new Int32Array(Math.floor(width * pixelRatio)).fill(-1);
        spans.forEach(([x0, x1], k) => {
          const layer = BAR_PLOIDY[shown[k]];
          if (!layer) {
            out.fill(2 * k, x0, x1);
            return;
          }
          const n = barPixels(ploidyBarFraction(rows[r]?.[layer]?.ploidy, max), x1 - x0 - 2);
          for (let x = 1; x < x1 - x0 - 1; x += 1) out[x0 + x] = x <= n ? 2 * k : 2 * k + 1;
        });
        return out;
      },
      colorAt: (r, c) => {
        if (c % 2) return track;
        const f = shown[c / 2];
        const layer = BAR_PLOIDY[f];
        if (layer) return packRGBA(hexToRgb(ploidyDeviationColor(ploidyDeviation(rows[r]?.[layer]?.ploidy, modal))));
        const hex = levels[f]?.[`${cellById.get(rows[r]?.id)?.[f] ?? ""}`];
        return hex ? packRGBA(hexToRgb(hex)) : blank;
      },
    };
  }, [shown, width, pixelRatio, rows, max, modal, levels, cellById, pt]);
  if (!width) return null;
  return (
    <div style={{ width, flex: "none" }} data-ab-strips={shown.join(",")}>
      <StripLabels labels={labels} columnWidth={COL} height={labelHeight} />
      <HeatmapCanvas width={width} height={height} nRows={rows.length} cols={cols} colorAt={colorAt} pixelRatio={pixelRatio} onHover={onHover} onLeave={onLeave} onClick={onClick} />
      <div style={{ height: AXIS_H }} />
    </div>
  );
}

export function AbStripsMenu({ strips, bars, onChange }) {
  const items = [...Object.keys(BAR_PLOIDY).map((b) => ({ value: b, label: `Ploidy ${BAR_PLOIDY[b]}` })), ...strips.options.map((f) => ({ value: f, label: f === "clone_id" ? "Clade" : fieldLabel(f), title: f }))];
  return (
    <Space size={4}>
      <Text type="secondary">Bars beside the tree</Text>
      <Select size="small" mode="multiple" allowClear maxTagCount="responsive" style={{ minWidth: 220, maxWidth: 420 }} value={bars.filter((b) => items.some((o) => o.value === b))} onChange={onChange} options={items} data-ab-barsmenu />
    </Space>
  );
}

const Swatch = ({ color, text }) => (
  <span className="sc-legend-item">
    <span className="sc-legend-swatch" style={{ background: color }} />
    <Text type="secondary">{text}</Text>
  </span>
);

export function AbStripsLegend({ strips }) {
  const { shown, modal, max, levels } = strips;
  return (
    <>
      {shown.some((f) => BAR_PLOIDY[f]) && modal != null && (
        <Space size={4} wrap className="sc-legend" style={{ marginRight: 16 }}>
          <Text strong type="secondary">Ploidy A, B</Text>
          <Swatch color={ploidyDeviationColor(-1.5)} text="below" />
          <Swatch color={ploidyDeviationColor(0)} text={`most common in A: ${modal.toFixed(2)}`} />
          <Swatch color={ploidyDeviationColor(1.5)} text="above" />
          <Text type="secondary">{`bar = 0 to ${max.toFixed(1)}, both graphs`}</Text>
        </Space>
      )}
      {shown.filter((f) => !BAR_PLOIDY[f] && f !== "clone_id").map((f) => (
        <Space key={f} size={4} wrap className="sc-legend" style={{ marginRight: 16 }}>
          <Text strong type="secondary">{fieldLabel(f)}</Text>
          {Object.entries(levels[f] || {}).map(([level, color]) => <Swatch key={level} color={color} text={level} />)}
        </Space>
      ))}
    </>
  );
}
