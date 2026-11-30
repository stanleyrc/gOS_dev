import React from "react";
import { Button, Checkbox, Select, Space, Tooltip, Typography } from "antd";
import { CF_COLOR_BY, MIN_STEM_OPTIONS, STEM_BINS, STEM_COLORS, levelOptions } from "../../helpers/singleCell/cladesFinal";
import { lineageColor } from "./cladeIcicleCanvas";

const { Text } = Typography;
const COLOR_BY_LABEL = { partition: "Clade group (partition)", deepest: "Deepest clade", lineage: "Lineage", none: "No clade strip" };

/**
 * Toolbar row for the paper's final clades: overlay on/off, level, minimum stem, the strip coloring, icicle and lineage
 * columns, a clade picker that selects the clade's cells, and "show only" to hide every other cell.
 */
export default function CladeFinalControls({ doc, settings, onChange, nShown, onPick, isolate, onIsolate, onShowAll, selectedCount, treeIsPaper, onDrawPaper }) {
  const levels = levelOptions(doc);
  const levelLabel = (v) => (v === "all" ? "All levels" : v === "terminal" ? "Terminal" : `L${v}`);
  const cladeOptions = doc.clades
    .filter((c) => Number(c.stem_snvs) >= settings.minStem)
    .map((c) => ({ value: c.id, label: `${c.id} · ${c.cells} cells · ${Math.round(c.stem_snvs)} stem SNVs · L${c.level}` }));
  const lineageOptions = (doc.lineages || []).map((l, k) => ({ value: `lineage:${k}`, label: `${l.name} · ${l.cells} cells${l.monophyletic === false ? " · not monophyletic" : ""}` }));
  return (
    <div className="sc-toolbar-row">
      <Text strong className="sc-toolbar-row-label">
        <Tooltip title={doc.definition}>Final clades</Tooltip>
      </Text>
      <Space wrap size={[12, 6]}>
        <Checkbox checked={settings.overlay} onChange={(e) => onChange({ cfOverlay: e.target.checked })}>
          On the tree ({nShown} shown)
        </Checkbox>
        <Space size={4}>
          <Text type="secondary">Level</Text>
          <Select size="small" virtual={false} listHeight={420} style={{ width: 110 }} value={settings.level} onChange={(v) => onChange({ cfLevel: v })}
            options={levels.map((v) => ({ value: v, label: levelLabel(v) }))} aria-label="Clade level" />
        </Space>
        <Space size={4}>
          <Text type="secondary">Min. stem</Text>
          <Select size="small" style={{ width: 96 }} value={settings.minStem} onChange={(v) => onChange({ cfMinStem: v })}
            options={MIN_STEM_OPTIONS.map((v) => ({ value: v, label: `${v} SNVs` }))} aria-label="Minimum stem SNVs" />
        </Space>
        <Space size={4}>
          <Text type="secondary">Color cells by</Text>
          <Select size="small" style={{ width: 190 }} value={settings.colorBy} onChange={(v) => onChange({ cfColorBy: v })}
            options={CF_COLOR_BY.map((v) => ({ value: v, label: COLOR_BY_LABEL[v] }))} aria-label="Color cells by" />
        </Space>
        <Checkbox checked={settings.icicle} onChange={(e) => onChange({ cfIcicle: e.target.checked })}>
          <Tooltip title="Levels × cells in tree order, beside the tree; fill = stem SNVs of the clade. Click a block to select its cells.">Icicle</Tooltip>
        </Checkbox>
        {(doc.lineages || []).length > 0 && (
          <Checkbox checked={settings.lineages} onChange={(e) => onChange({ cfLineages: e.target.checked })}>
            <Tooltip title="Event-defined lineages (Figs 4–5 and other named lineages) as bars beside the icicle; hatched = not monophyletic on the paper tree.">Lineages</Tooltip>
          </Checkbox>
        )}
        <Select
          size="small"
          showSearch
          allowClear
          style={{ width: 300 }}
          placeholder="Select a clade or lineage…"
          value={settings.picked || undefined}
          onChange={(v) => onPick(v || null)}
          options={[{ label: "Clades", options: cladeOptions }, ...(lineageOptions.length ? [{ label: "Lineages", options: lineageOptions }] : [])]}
          optionFilterProp="label"
          aria-label="Select a clade"
        />
        {isolate ? (
          <Button size="small" onClick={onShowAll}>Show all cells</Button>
        ) : (
          <Tooltip title="Hide every other cell in the tree, the copy-number heat map and the panels aligned to the tree">
            <Button size="small" disabled={!selectedCount} onClick={onIsolate}>Show only selected ({selectedCount})</Button>
          </Tooltip>
        )}
        {!treeIsPaper && (
          <Button size="small" type="link" onClick={onDrawPaper}>Draw the paper tree (clades were called on it)</Button>
        )}
      </Space>
      <div style={{ width: "100%", display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 11 }}>
        <Text type="secondary" style={{ fontSize: 11 }}>Icicle fill = stem SNVs:</Text>
        {STEM_BINS.map((b, k) => (
          <span key={b.label} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 10, height: 10, background: STEM_COLORS[k], display: "inline-block" }} />
            {b.label}
          </span>
        ))}
        {settings.lineages && (doc.lineages || []).map((l, k) => (
          <span key={l.name} style={{ display: "inline-flex", alignItems: "center", gap: 3 }} title={l.relation || ""}>
            <span style={{ width: 10, height: 10, display: "inline-block", background: l.monophyletic === false ? `repeating-linear-gradient(90deg, ${lineageColor(k)} 0 2px, transparent 2px 3px)` : lineageColor(k) }} />
            {l.name}{l.monophyletic === false ? " (not monophyletic)" : ""}
          </span>
        ))}
        <Text type="secondary" style={{ fontSize: 11 }}>
          {doc.tumor_cells_in_report} of {doc.tumor_cells} tumor cells of the clade set are in this report; {doc.tumor_cells_on_paper_tree} on the paper tree.
        </Text>
      </div>
    </div>
  );
}
