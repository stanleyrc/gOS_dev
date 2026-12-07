import React, { useEffect, useMemo, useState } from "react";
import { Alert, Input, Space, Table, Tag, Typography } from "antd";
import { tryGet } from "../../../redux/singleCell/loaders";
import { useSelector } from "react-redux";
import { compareValues, filterSampleRows, formatCell, pinPatientColumns, tagColors } from "../../../helpers/singleCell/sampleTable";
import { datasetFeature } from "../../../helpers/datasetFeatures";

const { Text, Paragraph } = Typography;

function buildColumns(spec, rows, onOpenReport) {
  return spec.map((c) => {
    const colors = c.type === "tag" ? tagColors(rows, c.key) : null;
    const render = (v, row) => {
      if (v == null || v === "") return <Text type="secondary">–</Text>;
      if (c.type === "report" || c.type === "patient") {
        const id = c.type === "report" ? row[c.idKey || c.key] : v;
        return <Typography.Link onClick={() => onOpenReport && onOpenReport(`${id}`)}>{`${v}`}</Typography.Link>;
      }
      if (c.type === "tag") return <Tag color={colors[`${v}`]}>{`${v}`}</Tag>;
      if (c.type === "number") return formatCell(v, c.digits ?? 2);
      return `${v}`;
    };
    return {
      key: c.key,
      dataIndex: c.key,
      title: c.help ? <span title={c.help}>{c.title || c.key}</span> : c.title || c.key,
      width: c.width,
      fixed: c.fixed,
      sorter: (a, b) => compareValues(a[c.key], b[c.key]),
      render,
    };
  });
}

/**
 * Cohort sample table from `<dataPath>_cohort/sample_table.json`
 * ({ title, description, columns: [{ key, title, type, width, help }], rows: [...] }).
 * Columns of type "report" / "patient" open that report; "tag" columns are colored by value.
 */
export default function CohortSampleTable({ dataset, onOpenReport }) {
  const [state, setState] = useState({ status: "loading" });
  const [query, setQuery] = useState("");
  useEffect(() => {
    let live = true;
    if (!dataset) return undefined;
    tryGet(`${dataset.dataPath}_cohort/sample_table.json`).then((r) => live && setState(r));
    return () => {
      live = false;
    };
  }, [dataset]);
  const data = state.status === "ok" ? state.data : null;
  const rows = useMemo(() => filterSampleRows(data?.rows || [], query), [data, query]);
  // scDefaults.pinPatientColumn: the patient link stays pinned on the left with the sample
  const pinPatient = useSelector((s) => datasetFeature(s.Settings.dataset, "pinPatientColumn"));
  const columns = useMemo(() => {
    const spec = data?.columns || [];
    return buildColumns(pinPatient ? pinPatientColumns(spec) : spec, data?.rows || [], onOpenReport);
  }, [data, onOpenReport, pinPatient]);
  if (state.status === "loading") return <Text type="secondary">Loading sample table…</Text>;
  if (!data) return <Alert type="info" showIcon message="Sample table not available (no _cohort/sample_table.json for this dataset)" />;
  return (
    <Space direction="vertical" style={{ width: "100%" }} size={8}>
      {data.title && <Text strong>{data.title}</Text>}
      {data.description && <Paragraph type="secondary" style={{ marginBottom: 0 }}>{data.description}</Paragraph>}
      <Input.Search allowClear placeholder="Filter rows (any column)" style={{ maxWidth: 360 }} onChange={(e) => setQuery(e.target.value)} />
      <Table
        size="small"
        rowKey={(r, i) => `${r.sample ?? r.id ?? i}`}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 100, hideOnSinglePage: true }}
        scroll={{ x: "max-content" }}
      />
    </Space>
  );
}
