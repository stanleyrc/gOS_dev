import React from "react";
import { Button, Checkbox, Select, Space, Tooltip, Typography } from "antd";
import { CaretDownOutlined, CaretRightOutlined } from "@ant-design/icons";
import {
  CF_COLOR_BY, CF_COLOR_BY_LABEL, MIN_STEM_OPTIONS, STEM_BINS, STEM_COLORS, flatGroups, groupOptionLabel, hasFlatLabels, levelOptions,
} from "../../helpers/singleCell/cladesFinal";
import { lineageColor } from "./cladeIcicleCanvas";

const { Text } = Typography;
const GROUP_KEYS = new Set(["flat_clade_A", "flat_clade_B", "clade", "flat_clade_A", "lineage_main", "partition", "deepest"]);
const real = (g) => g.id !== "unassigned" && !`${g.id}`.startsWith("not available");

/**
 * Toolbar for the paper's final clades. Default: one label per cell ("Color cells by", clade by default) plus the lineage strip,
 * a picker that selects a group's cells and "show only selected". The nested clades (boxes on the tree, level / min-stem
 * filters, icicle, lineage bars) sit in a collapsed "Advanced: nested clades" section and are off until switched on.
 */
export default function CladeFinalControls({ doc, settings, advancedOpen, nShown, onChange, onPick, isolate, onIsolate, onShowAll, selectedCount, treeIsPaper, onDrawPaper }) {
  const flat = hasFlatLabels(doc);
  const colorChoices = CF_COLOR_BY.filter((v) => flat || !["clade", "flat_clade_B", "flat_clade_A", "lineage_main"].includes(v));
  const levels = levelOptions(doc);
  const levelLabel = (v) => (v === "all" ? "All levels" : v === "terminal" ? "Terminal" : `L${v}`);
  const pickKey = GROUP_KEYS.has(settings.colorBy) ? settings.colorBy : flat ? "flat_clade_A" : "partition";
  const groupOptions = flatGroups(doc, pickKey).filter(real).map((g) => ({ value: `group:${pickKey}:${g.id}`, label: groupOptionLabel(g, doc.patient) }));
  const lineageOptions = flat && pickKey !== "lineage_main"
    ? flatGroups(doc, "lineage_main").filter(real).map((g) => ({ value: `group:lineage_main:${g.id}`, label: groupOptionLabel(g, doc.patient) }))
    : [];
  const nestedOptions = settings.nested
    ? doc.clades.filter((c) => Number(c.stem_snvs) >= settings.minStem).map((c) => ({ value: c.id, label: `${c.id} · ${c.cells} cells · ${Math.round(c.stem_snvs)} stem SNVs · L${c.level}` }))
    : [];
  const pickerGroups = [
    { label: CF_COLOR_BY_LABEL[pickKey], options: groupOptions },
    ...(lineageOptions.length ? [{ label: "Lineages", options: lineageOptions }] : []),
    ...(nestedOptions.length ? [{ label: "Nested clades", options: nestedOptions }] : []),
  ];
  return (
    <div className="sc-toolbar-row" data-testid="clade-final-controls">
      <Text strong className="sc-toolbar-row-label">
        <Tooltip title={flat ? (doc.flat_definitions?.[settings.colorBy] || doc.definition) : doc.definition}>Clades</Tooltip>
      </Text>
      <Space wrap size={[12, 6]}>
        <Space size={4}>
          <Text type="secondary">Color cells by</Text>
          <Select size="small" style={{ width: 250 }} value={settings.colorBy} onChange={(v) => onChange({ cfColorBy: v })}
            options={colorChoices.map((v) => ({ value: v, label: CF_COLOR_BY_LABEL[v] }))} aria-label="Color cells by" />
        </Space>
        <Checkbox checked={settings.treeColor} disabled={settings.colorBy === "none"} onChange={(e) => onChange({ cfTreeColor: e.target.checked })} data-testid="cf-tree-color">
          <Tooltip title="Draw each group's whole subtree (its stem branch down to its tips) in the group's color; unassigned branches stay in the default color.">Color clades on tree</Tooltip>
        </Checkbox>
        <Select
          size="small"
          showSearch
          allowClear
          style={{ width: 300 }}
          placeholder="Select a clade or lineage…"
          value={settings.picked || undefined}
          onChange={(v) => onPick(v || null)}
          options={pickerGroups}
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
        <Button size="small" type="text" onClick={() => onChange({ cfAdvancedOpen: !advancedOpen })} aria-expanded={advancedOpen} data-testid="cf-advanced-toggle">
          {advancedOpen ? <CaretDownOutlined /> : <CaretRightOutlined />} Advanced: nested clades{settings.nested ? " (on)" : ""}
        </Button>
      </Space>
      {advancedOpen && (
        <div style={{ width: "100%", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", paddingLeft: 8, borderLeft: "2px solid #e5e5e5" }}>
          <Checkbox checked={settings.nested} onChange={(e) => onChange({ cfNested: e.target.checked })} data-testid="cf-nested-toggle">
            <Tooltip title={doc.definition}>Show nested clades</Tooltip>
          </Checkbox>
          {settings.nested && (
            <>
              <Checkbox checked={settings.overlay} onChange={(e) => onChange({ cfOverlay: e.target.checked })}>
                Boxes on the tree ({nShown} shown)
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
              <Checkbox checked={settings.icicle} onChange={(e) => onChange({ cfIcicle: e.target.checked })}>
                <Tooltip title="Levels × cells in tree order, beside the tree; fill = stem SNVs of the clade. Click a block to select its cells.">Icicle</Tooltip>
              </Checkbox>
              {(doc.lineages || []).length > 0 && (
                <Checkbox checked={settings.lineages} onChange={(e) => onChange({ cfLineages: e.target.checked })}>
                  <Tooltip title="Event-defined lineages (Figs 4–5 and other named lineages) as bars beside the icicle; hatched = not monophyletic on the paper tree.">Lineage bars</Tooltip>
                </Checkbox>
              )}
              <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 11 }}>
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
              </span>
            </>
          )}
          <Text type="secondary" style={{ fontSize: 11 }}>
            {doc.tumor_cells_in_report} of {doc.tumor_cells} tumor cells of the clade set are in this report; {doc.tumor_cells_on_paper_tree} on the paper tree.
          </Text>
        </div>
      )}
    </div>
  );
}
