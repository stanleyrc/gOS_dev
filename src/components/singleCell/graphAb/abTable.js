import React from "react";
import { Table } from "antd";
import { nullsLast, rescaled } from "../../../helpers/singleCell/graphAb";

const f1 = (v) => (v == null ? "n/a" : `${+v.toFixed(1)}`);
const signed = (v) => {
  if (v == null) return "n/a";
  const r = +v.toFixed(1);
  return r > 0 ? `+${r}` : `${r || 0}`;
};
const gap = (v) => (v == null ? "n/a" : `${+(100 * v).toFixed(2)}%`);
const VERDICT = { better: "better", same: "same", worse: "worse" };
const VCOLOR = { better: "#237804", worse: "#cf1322" };

/** Per-cell scores of both graphs; every column sorts (missing values last); a click selects the cell. */
export default function AbTable({ rows, selected, onToggle, nameOf, emptyText }) {
  const col = (title, key, get, show, extra = {}) => ({ title, key, align: "right", render: (_, r) => show(get(r)), sorter: nullsLast(get), ...extra });
  const pair = (title, get, show) => ({
    title,
    children: [col("A", `${title}A`, (r) => get(r.A), show), col("B", `${title}B`, (r) => get(r.B), show)],
  });
  const at = (k) => (l) => l?.[k] ?? null;
  const unsolved = (r) => [r.A && r.A.solved === false ? "A" : null, r.B && r.B.solved === false ? "B" : null].filter(Boolean).join(", ");
  const loose = pair("CN at loose ends", at("loose"), f1);
  loose.children.push(col("B - A", "dl", (r) => r.dLoose, signed, { width: 90 }));
  const depth = pair("Depth error (CN)", at("depthErr"), f1);
  depth.children.push(col("B - A", "dd", (r) => r.dDepth, signed, { width: 90 }));
  const ploidy = pair("Ploidy", at("ploidy"), f1);
  ploidy.children[1].render = (_, r) => (rescaled(r.B) ? <strong style={{ color: "#ad4e00" }}>{f1(r.B.ploidy)}</strong> : f1(r.B?.ploidy ?? null));
  const columns = [
    { title: "Cell", key: "cell", fixed: "left", render: (_, r) => <>{nameOf(r.id)}{r.B?.note ? <div data-ab-note style={{ color: "#ad4e00", fontSize: 12 }}>{r.B.note}</div> : null}</>, sorter: (a, b) => a.k - b.k },
    { title: "Clade", key: "clade", render: (_, r) => r.clade || "", sorter: (a, b) => `${a.clade || ""}`.localeCompare(`${b.clade || ""}`) },
    ploidy,
    loose,
    depth,
    pair("Solver gap, first pass", at("gapFirst"), gap),
    pair("Solver gap, last pass", at("gapLast"), gap),
    { title: "Not solved", key: "ns", width: 110, render: (_, r) => unsolved(r), sorter: (a, b) => unsolved(a).length - unsolved(b).length },
    {
      title: "B vs A", key: "v",
      render: (_, r) => (!r.B ? `not available (${r.bMissing})` : r.same ? "same graph" : r.verdict ? <span style={{ color: VCOLOR[r.verdict], fontWeight: r.verdict === "same" ? 400 : 600 }}>{VERDICT[r.verdict]}{r.B.pending ? ", provisional" : ""}</span> : "no comparison"),
      sorter: (a, b) => `${a.B ? a.verdict || "z" : "zz"}`.localeCompare(`${b.B ? b.verdict || "z" : "zz"}`),
    },
  ];
  return (
    <Table
      size="small"
      bordered
      data-ab-table
      rowKey="id"
      columns={columns}
      dataSource={rows}
      pagination={false}
      locale={{ emptyText }}
      scroll={{ y: 240, x: "max-content" }}
      onRow={(r) => ({ onClick: () => onToggle(r.id), style: { cursor: "pointer", background: selected.has(r.id) ? "rgba(22,119,255,0.14)" : undefined }, "data-ab-row": r.id })}
    />
  );
}
