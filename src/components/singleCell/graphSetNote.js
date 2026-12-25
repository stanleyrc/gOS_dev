import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Table, Tag, Tooltip, Typography } from "antd";
import { casePath, tryGet } from "../../redux/singleCell/loaders";
import { datasetFeature } from "../../helpers/datasetFeatures";
import { GRAPH_SET_FILE, SOURCE_KINDS, kindText, parseGraphSet, tabSources } from "../../helpers/singleCell/graphSet";

const { Text, Link } = Typography;

/**
 * Line above the tabs (report) or above the cohort views: which genome graphs are shown, what the open tab still takes from
 * the graphs in use, and a list of all sources. Only for datasets with scDefaults.graphSet; `folder` is a report or "_cohort".
 */
export default function GraphSetNote({ folder, tab = null }) {
  const dataset = useSelector((s) => s.Settings.dataset);
  const on = datasetFeature(dataset, "graphSet") && Boolean(folder);
  const [state, setState] = useState({ status: "loading", set: null });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    setState({ status: "loading", set: null });
    tryGet(`${casePath(dataset, folder, GRAPH_SET_FILE)}?t=${Date.now()}`)
      .then((r) => ({ status: r.status, set: r.status === "ok" ? parseGraphSet(r.data) : null }))
      .catch(() => ({ status: "error", set: null }))
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [on, dataset, folder]);
  const groups = useMemo(() => tabSources(state.set, tab), [state.set, tab]);
  if (!on || state.status === "loading") return null;
  if (!state.set) return <div className="gos-graph-set-note" data-testid="graph-set-note"><Text type="secondary">{`Graph set: not available (no ${GRAPH_SET_FILE} for this page)`}</Text></div>;
  const { label, status, note, counts, sources, newName } = state.set;
  return (
    <div className="gos-graph-set-note" data-testid="graph-set-note" style={{ margin: "4px 0 8px", padding: "6px 10px", border: "1px solid var(--sc-border, #d9d9d9)", borderRadius: 4, fontSize: 13 }}>
      <Tooltip title={note}><Tag color="blue">{label}</Tag></Tooltip>
      {status ? <Text strong>{status}</Text> : null}
      {counts.map((c) => (
        <Tooltip key={c.label} title={c.tip}><span style={{ marginLeft: 14 }}><Text type="secondary">{`${c.label}: `}</Text>{c.value}</span></Tooltip>
      ))}
      <Link style={{ marginLeft: 14 }} onClick={() => setOpen(!open)} data-testid="graph-set-more">{open ? "Hide sources" : "All sources"}</Link>
      {groups.map((g) => (
        <div key={g.from} style={{ marginTop: 3 }}><Text type="secondary">{`${tab == null ? "Here" : "This tab"}, ${kindText(g.from, newName)}: `}</Text>{g.items.join("; ")}</div>
      ))}
      {open ? (
        <>
          {note ? <div style={{ margin: "6px 0" }}>{note}</div> : null}
          <Table
            size="small"
            pagination={false}
            rowKey="what"
            dataSource={sources}
            columns={[
              { title: "Shown", dataIndex: "what" },
              { title: "Source", dataIndex: "from", render: (k) => <Tag color={SOURCE_KINDS[k].color}>{kindText(k, newName)}</Tag> },
              { title: "Note", dataIndex: "note" },
            ]}
          />
        </>
      ) : null}
    </div>
  );
}
