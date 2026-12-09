import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Empty, Segmented, Input, InputNumber, Select, Skeleton, Space, Switch, Table, Tag, Tooltip, Typography } from "antd";
import useCohortExport from "./useCohortExport";
import { getOpenInNewTab } from "../../../helpers/singleCell/openInNewTab";
import CohortWalksStacked from "./cohortWalksStacked";
import { STACK_MAX, capSelection, parseStackState, withStackState } from "../../../helpers/singleCell/walksStacked";
import { PASS_LABEL, PASS_RULE, amplifiedHidden, walkPassFilter, walkRecurrentFilter, recurrentHidden, rowInDataset, rowOpenable, WALKS_FILTER_DEFAULTS, WALK_STATUSES, parseWalkFilters, selectWalkRows, walkRowCounts, walkRowHref, withWalkFilters } from "../../../helpers/singleCell/walksIndex";

const { Text } = Typography;

const STATUS_COLOR = { curated: "green", figure: "blue", unchecked: "default" };
const STATUS_LABEL = { curated: "curated", figure: "in figure, not checked", unchecked: "not checked" };
const HIST_BINS = ["1", "2-4", "5-9", "10-19", "20-49", "50-99", "100+"];

const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? "–" : v.toLocaleString(undefined, { maximumFractionDigits: d }));

/** Carriers per copy bin, as tiny bars. */
function CarrierBars({ hist }) {
  const h = Array.isArray(hist) ? hist : [];
  const max = Math.max(1, ...h);
  if (!h.some((x) => x > 0)) return <Text type="secondary">–</Text>;
  return (
    <Tooltip title={h.map((n, i) => `${HIST_BINS[i]} copies: ${n} cells`).join(" · ")}>
      <svg width={h.length * 7} height={18} aria-label="carriers per copy bin">
        {h.map((n, i) => {
          const bh = n ? Math.max(1.5, (16 * n) / max) : 0;
          return <rect key={i} x={i * 7} y={18 - bh} width={5.5} height={bh} fill="#1677ff" opacity={0.8} />;
        })}
      </svg>
    </Tooltip>
  );
}

/**
 * Every ecDNA / amplicon walk across the cohort (_cohort/walks_index.json): all its names, carriers and copies,
 * curated / figure / not-checked status and walk set; filters live in the URL; a row opens the tumor's ecDNA tab
 * with that walk selected.
 */
export default function CohortWalksPanel({ dataset, reports = null }) {
  const { status, data } = useCohortExport(dataset, "walks_index.json");
  const [f, setF] = useState(() => parseWalkFilters(typeof window === "undefined" ? "" : window.location.search));
  const update = (patch) => setF((prev) => ({ ...prev, ...patch }));
  // selected walks (stacked genome view) and its options, in the URL (?wsel=..&wscol=..&wsord=..&wssort=..)
  const [stack, setStackRaw] = useState(() => parseStackState(typeof window === "undefined" ? "" : window.location.search));
  const setStack = useCallback((patch) => setStackRaw((prev) => ({ ...prev, ...patch })), []);
  const [capNote, setCapNote] = useState("");
  const stackRef = useRef(null);
  useEffect(() => {
    try {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${withStackState(withWalkFilters(window.location.search, f), stack)}${window.location.hash}`);
    } catch (e) {
      // URL persistence is a convenience only
    }
  }, [f, stack]);
  const all = useMemo(() => data?.rows || [], [data]);
  const shown = useMemo(() => selectWalkRows(all, f), [all, f]);
  const counts = useMemo(() => walkRowCounts(shown), [shown]);
  const ampHidden = useMemo(() => amplifiedHidden(all, f), [all, f]);
  const recHidden = useMemo(() => recurrentHidden(all, f), [all, f]);
  const tumors = useMemo(() => [...new Set(all.map((r) => r.tumor))].sort(), [all]);
  const walkSets = useMemo(() => [...new Set(all.map((r) => r.walk_set))].sort(), [all]);
  const selectedRows = useMemo(() => {
    const byKey = new Map(all.map((r) => [r.key, r]));
    return stack.keys.map((k) => byKey.get(k)).filter(Boolean);
  }, [all, stack.keys]);
  const datasetId = dataset?.id;
  // the dataset's own reports: rows of those open here, others in the full dataset (marked *)
  const reportsKey = Array.isArray(reports) ? reports.join("|") : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reportSet = useMemo(() => (Array.isArray(reports) && reports.length ? new Set(reports.map((x) => `${x}`)) : null), [reportsKey]);
  const inDs = useCallback((r) => rowInDataset(r, reportSet), [reportSet]);
  const hrefOfRow = useCallback((r) => walkRowHref(r, { dataset: datasetId, fallbackDataset: "gbm-sc", reports: reportSet }), [datasetId, reportSet]);
  const scrollToStack = () => setTimeout(() => stackRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  if (status === "loading") return <Skeleton active />;
  if (!data) return <Empty description="Cohort walk index not available (_cohort/walks_index.json not exported; skilift gos_sc_walks_index.py)." />;

  const hrefOf = hrefOfRow;
  const open = (r) => {
    const href = hrefOf(r);
    if (!href) return;
    if (getOpenInNewTab()) window.open(href, "_blank", "noopener");
    else window.location.assign(href);
  };
  const sortOrder = (key) => (f.sort === key ? (f.desc ? "descend" : "ascend") : null);
  const num = (key, title, d = 0, width = 90) => ({ key, title, dataIndex: key, width, align: "right", sorter: true, sortOrder: sortOrder(key), render: (v) => fmt(v, d) });
  const columns = [
    { key: "tumor", title: "Tumor", dataIndex: "tumor", width: 80, sorter: true, sortOrder: sortOrder("tumor") },
    {
      key: "display_name",
      title: "Walk (all names)",
      dataIndex: "display_name",
      sorter: true,
      sortOrder: sortOrder("display_name"),
      render: (v, r) => {
        const href = hrefOf(r);
        return (
          <Space direction="vertical" size={2}>
            {href ? (
              <a href={href} onClick={(e) => { e.preventDefault(); e.stopPropagation(); open(r); }}><Text strong>{v}</Text></a>
            ) : (
              <Tooltip title={r.link_note || "no gOS walk to open"}><Text strong>{v}</Text></Tooltip>
            )}
            {(r.aliases || []).length > 0 && (
              <Space size={[2, 2]} wrap>
                {r.aliases.map((a) => <Tag key={a} style={{ margin: 0, fontSize: 11 }}>{a}</Tag>)}
              </Space>
            )}
          </Space>
        );
      },
    },
    {
      key: "status",
      title: "Status",
      dataIndex: "status",
      width: 150,
      sorter: true,
      sortOrder: sortOrder("status"),
      render: (v, r) => (
        <Space direction="vertical" size={2}>
          <Tag color={STATUS_COLOR[v]} style={{ margin: 0 }}>{STATUS_LABEL[v] || v}</Tag>
          {r.figure_panel && <Tooltip title={r.figure_panel}><Text type="secondary" style={{ fontSize: 11 }}>{r.figure_panel.slice(0, 40)}{r.figure_panel.length > 40 ? "…" : ""}</Text></Tooltip>}
        </Space>
      ),
    },
    {
      key: "walk_set",
      title: "Walk set",
      dataIndex: "walk_set",
      width: 110,
      sorter: true,
      sortOrder: sortOrder("walk_set"),
      render: (v, r) => (
        <Tooltip title={(!rowOpenable(r) && r.link_note) || (inDs(r) ? `report ${r.report}` : `report ${r.report}: not in this dataset (not the patient's default report); opens in the full dataset`)}>
          <Text style={{ fontSize: 12 }}>{v}{rowOpenable(r) && !inDs(r) ? " *" : ""}</Text>
        </Tooltip>
      ),
    },
    {
      key: "filter",
      title: "Filter",
      width: 120,
      render: (_, r) => {
        const pf = walkPassFilter(r);
        return (
          <Space direction="vertical" size={2}>
            <Tooltip title={pf.status === "PASS" ? PASS_LABEL.replace(" only", "") : `FAIL: ${pf.reason}`}>
              <Tag color={pf.status === "PASS" ? "green" : "default"} style={{ margin: 0 }}>{pf.status}</Tag>
            </Tooltip>
            {pf.status === "FAIL" && <Text type="secondary" style={{ fontSize: 11 }}>{pf.reason}</Text>}
            {r.repeated_loop && <Tooltip title="> 100 segments: the same short loop repeated many times"><Tag color="orange" style={{ margin: 0, fontSize: 11 }}>repeated short loop (likely artifact)</Tag></Tooltip>}
          </Space>
        );
      },
    },
    {
      key: "filter_recurrent",
      title: "Recurrent",
      width: 130,
      render: (_, r) => {
        const rf = walkRecurrentFilter(r);
        if (!rf) return <Text type="secondary" style={{ fontSize: 11 }}>not computed</Text>;
        return (
          <Space direction="vertical" size={2}>
            <Tooltip title="FAIL: only 1 carrier cell, or a cell-specific variant (junction and bp Jaccard both ≥ 0.8) of a walk with more carriers">
              <Tag color={rf.status === "PASS" ? "green" : "default"} style={{ margin: 0 }}>{rf.status}</Tag>
            </Tooltip>
            {rf.reason && <Text type="secondary" style={{ fontSize: 11 }}>{rf.reason}</Text>}
          </Space>
        );
      },
    },
    { key: "circular", title: "Circular", dataIndex: "circular", width: 70, render: (v) => (v ? "yes" : "no") },
    num("n_cells", "Cells", 0, 70),
    num("n_tumor_cells", "Tumor cells", 0, 80),
    num("total_copies", "Total copies", 0, 95),
    num("median_copies", "Median / carrier", 1, 90),
    num("max_copies", "Max", 0, 70),
    { key: "hist", title: "Carriers by copies", dataIndex: "carrier_hist", width: 90, render: (h) => <CarrierBars hist={h} /> },
    num("span_mb", "Span (Mb)", 2, 80),
    num("n_nodes", "Segments", 0, 75),
    {
      key: "drivers",
      title: "Driver genes / genes",
      dataIndex: "driver_genes",
      width: 200,
      sorter: true,
      sortOrder: sortOrder("drivers"),
      render: (d, r) => (
        <Tooltip title={(r.genes || []).join(", ")}>
          <Space size={[2, 2]} wrap>
            {(d || []).map((g) => <Tag key={g} color="volcano" style={{ margin: 0 }}>{g}</Tag>)}
            {!(d || []).length && <Text type="secondary" style={{ fontSize: 12 }}>{(r.genes || []).slice(0, 3).join(", ")}{(r.genes || []).length > 3 ? ` +${r.genes.length - 3}` : ""}</Text>}
          </Space>
        </Tooltip>
      ),
    },
  ];
  const sm = data.summary || {};
  return (
    <Card size="small" title="ecDNA walks across the cohort" className="sc-walks-cohort">
      <Space direction="vertical" size={10} style={{ width: "100%" }}>
        <Text type="secondary">
          Every walk of every tumor with all of its names (figure, curated, gOS label, peel name, amplicon id). Click a walk to open the
          tumor's ecDNA tab with it selected. {sm.n_curated ?? 0} curated, {sm.n_figure_not_checked ?? 0} drawn in figures but not checked
          by hand, {sm.n_figure_share_only ?? 0} figure walks without a gOS walk.
          {(sm.tumors_without_walks || []).length > 0 && ` No walks exported for ${sm.tumors_without_walks.join(", ")}.`}
        </Text>
        <Space wrap size={[12, 8]}>
          <Select mode="multiple" allowClear placeholder="All tumors" style={{ minWidth: 180 }} value={f.tumors} onChange={(v) => update({ tumors: v })} options={tumors.map((t) => ({ value: t, label: t }))} />
          <Select mode="multiple" allowClear placeholder="Any status" style={{ minWidth: 200 }} value={f.statuses} onChange={(v) => update({ statuses: v })} options={WALK_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
          <Select mode="multiple" allowClear placeholder="All walk sets" style={{ minWidth: 160 }} value={f.walkSets} onChange={(v) => update({ walkSets: v })} options={walkSets.map((s) => ({ value: s, label: s }))} />
          <Space size={4}><Switch size="small" checked={f.circularOnly} onChange={(v) => update({ circularOnly: v })} /><Text>circular only</Text></Space>
          <Tooltip title={`PASS walk: max ≥ ${PASS_RULE.minMax} copies in a cell, ≥ ${PASS_RULE.minTotal} copies in total over cells and span ≥ ${PASS_RULE.minSpanKb} kb; no carrier-count requirement. 'regenerated sets' applies it to the walks_regen_* rows only (default), 'all sets' to every row.`}>
            <Space size={4}>
              <Text>{PASS_LABEL}</Text>
              <Segmented size="small" value={f.amplified} onChange={(v) => update({ amplified: v })} options={[{ value: "auto", label: "regenerated sets" }, { value: "on", label: "all sets" }, { value: "off", label: "off" }]} />
            </Space>
          </Tooltip>
          <Tooltip title="Only walks passing the recurrent filter: more than 1 carrier cell, and not a cell-specific variant of a walk with more carriers">
            <Space size={4}><Switch size="small" checked={f.recurrentOnly} onChange={(v) => update({ recurrentOnly: v })} /><Text>recurrent only</Text></Space>
          </Tooltip>
          <Space size={4}><Text>min cells</Text><InputNumber size="small" min={0} value={f.minCells} onChange={(v) => update({ minCells: v || 0 })} style={{ width: 70 }} /></Space>
          <Space size={4}><Text>min total copies</Text><InputNumber size="small" min={0} value={f.minTotal} onChange={(v) => update({ minTotal: v || 0 })} style={{ width: 80 }} /></Space>
          <Space size={4}><Text>min median copies</Text><InputNumber size="small" min={0} value={f.minMedian} onChange={(v) => update({ minMedian: v || 0 })} style={{ width: 70 }} /></Space>
          <Input.Search size="small" allowClear placeholder="gene or driver" style={{ width: 150 }} defaultValue={f.gene} onSearch={(v) => update({ gene: v })} onChange={(e) => !e.target.value && update({ gene: "" })} />
          <Input.Search size="small" allowClear placeholder="any walk name" style={{ width: 170 }} defaultValue={f.name} onSearch={(v) => update({ name: v })} onChange={(e) => !e.target.value && update({ name: "" })} />
          {JSON.stringify({ ...f, sort: 0, desc: 0 }) !== JSON.stringify({ ...WALKS_FILTER_DEFAULTS, sort: 0, desc: 0 }) && <a onClick={() => setF({ ...WALKS_FILTER_DEFAULTS, sort: f.sort, desc: f.desc })}>reset filters</a>}
        </Space>
        <Text>
          <Text strong>{counts.n}</Text> of {all.length} walks shown
          {recHidden > 0 && <Text type="secondary">{` · ${recHidden} hidden as not recurrent (1 carrier cell, or a variant of a walk with more carriers)`}</Text>}
          {ampHidden > 0 && <Text type="secondary">{` · ${ampHidden} hidden as FAIL (max < ${PASS_RULE.minMax} copies in every cell, < ${PASS_RULE.minTotal} copies in total, or span < ${PASS_RULE.minSpanKb} kb)`}</Text>}
          {Object.keys(counts.status).length > 0 && ` (${WALK_STATUSES.filter((s) => counts.status[s]).map((s) => `${counts.status[s]} ${STATUS_LABEL[s]}`).join(", ")})`}
        </Text>
        {all.some((r) => rowOpenable(r) && !inDs(r)) && (
          <Alert type="info" showIcon message="* walks from a report that is not the patient's default one; their link opens that report in the full dataset." style={{ padding: "2px 8px" }} />
        )}
        <Space wrap size={[8, 6]}>
          <Button size="small" type="primary" disabled={!stack.keys.length} onClick={scrollToStack}>Show selected ({stack.keys.length})</Button>
          <Button
            size="small"
            disabled={!shown.length}
            onClick={() => {
              const c = capSelection(shown, STACK_MAX);
              setStack({ keys: c.keys });
              setCapNote(c.cut ? `Showing the first ${STACK_MAX} of ${shown.length} filtered walks (in table order); narrow the filters to see the rest.` : "");
              scrollToStack();
            }}
          >
            Show all filtered ({Math.min(shown.length, STACK_MAX)}{shown.length > STACK_MAX ? ` of ${shown.length}` : ""})
          </Button>
          {stack.keys.length > 0 && <a onClick={() => { setStack({ keys: [] }); setCapNote(""); }}>clear selection</a>}
          <Text type="secondary" style={{ fontSize: 12 }}>Tick walks to stack them on one genome track with their cells (up to {STACK_MAX}).</Text>
        </Space>
        {capNote && <Alert type="info" showIcon closable onClose={() => setCapNote("")} message={capNote} style={{ padding: "2px 8px" }} />}
        <Table
          size="small"
          rowKey="key"
          rowSelection={{
            selectedRowKeys: stack.keys,
            preserveSelectedRowKeys: true,
            hideSelectAll: true,
            columnWidth: 36,
            onChange: (keys) => setStack({ keys: keys.slice(0, STACK_MAX) }),
            getCheckboxProps: (r) => ({ disabled: !stack.keys.includes(r.key) && stack.keys.length >= STACK_MAX }),
          }}
          dataSource={shown}
          columns={columns}
          pagination={{ pageSize: 50, showSizeChanger: true, pageSizeOptions: [25, 50, 100, 200] }}
          scroll={{ x: 1500 }}
          onChange={(_, __, sorter) => {
            const s = Array.isArray(sorter) ? sorter[0] : sorter;
            if (s?.columnKey && s.order) update({ sort: s.columnKey, desc: s.order === "descend" });
            else update({ sort: WALKS_FILTER_DEFAULTS.sort, desc: true });
          }}
          onRow={(r) => ({
            onClick: (e) => {
              if (e?.target?.closest?.(".ant-table-selection-column")) return;
              open(r);
            },
            style: { cursor: hrefOf(r) ? "pointer" : "default" },
          })}
        />
        <div ref={stackRef}>
          {selectedRows.length > 0 && <CohortWalksStacked dataset={dataset} rows={selectedRows} allTumors={tumors} state={stack} setState={setStack} hrefOfRow={hrefOfRow} />}
        </div>
      </Space>
    </Card>
  );
}
