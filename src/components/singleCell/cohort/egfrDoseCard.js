import React, { useEffect, useMemo, useState } from "react";
import * as d3 from "d3";
import { Card, Empty, Segmented, Select, Space, Switch, Typography } from "antd";
import { DotChartOutlined } from "@ant-design/icons";
import useContainerWidth from "../useContainerWidth";
import SvgExportButton from "../svgExportButton";
import { tryGet } from "../../../redux/singleCell/loaders";
import { DOSE_MEASURES, DOSE_READOUTS, cladeFits, doseRows, egfrDoseBase, modelFit } from "../../../helpers/singleCell/egfrDose";
import { formatP } from "../../../helpers/singleCell/tests";
import { notAvailable } from "../../../helpers/singleCell/loadingState";
import { XAxis, YAxis } from "./charts";
import HintLine from "../hintLine";
import { INK, TYPE } from "../../../helpers/singleCell/plotTheme";

const { Text } = Typography;
const CLADE_INK = ["#3b6fb6", "#d9822b", "#3a9a5b", "#b04a8c", "#7d6bb3", "#8c6d3f", "#5b8f9e", "#a83c3c"];
const COPY_TICKS = [2, 4, 8, 16, 32, 64, 128, 256];

/**
 * EGFR dose within clades: per-cell EGFR copies (log2 axis) against one readout with library size, S/G2M and co-amplified
 * oncogene copies removed, carriers by default, colored by top-level clade with one fit line per clade. This is the view the
 * paper's Fig 6b model reads (dose within clades), as opposed to the pooled bins of the CN vs expression card above.
 */
export default function EgfrDoseCard({ summaries = [], datasets = [] }) {
  const [ref, width] = useContainerWidth(900);
  const dataset = useMemo(() => {
    const s = summaries[0];
    return s ? datasets.find((d) => `${d.id}` === `${s.record.datasetId}`) || null : null;
  }, [summaries, datasets]);
  const base = egfrDoseBase(dataset);
  const [index, setIndex] = useState({ status: "loading" });
  const [patient, setPatient] = useState(null);
  const [file, setFile] = useState({});
  const [readout, setReadout] = useState("SOX4");
  const [measure, setMeasure] = useState("graph_tx");
  const [carriersOnly, setCarriersOnly] = useState(true);
  const [residual, setResidual] = useState(true);

  useEffect(() => {
    if (!base) return undefined;
    let active = true;
    tryGet(`${base}index.json`).then((r) => {
      if (!active) return;
      const pts = r.status === "ok" ? r.data?.patients || [] : [];
      setIndex(r.status === "ok" ? { status: "ok", patients: pts } : { status: "missing" });
      if (pts.length) setPatient((p) => p || pts[0]);
    });
    return () => {
      active = false;
    };
  }, [base]);
  useEffect(() => {
    if (!base || !patient || file[patient]) return undefined;
    let active = true;
    tryGet(`${base}${patient}.json`).then((r) => active && setFile((f) => ({ ...f, [patient]: r })));
    return () => {
      active = false;
    };
  }, [base, patient]); // eslint-disable-line react-hooks/exhaustive-deps

  const json = file[patient]?.status === "ok" ? file[patient].data : null;
  const rows = useMemo(() => doseRows(json, { measure, readout, carriersOnly, residual }), [json, measure, readout, carriersOnly, residual]);
  const { fits, within } = useMemo(() => cladeFits(rows), [rows]);
  const clades = useMemo(() => [...new Set(rows.map((r) => r.clade))].sort((a, b) => `${a}`.localeCompare(`${b}`, undefined, { numeric: true })), [rows]);
  const color = (c) => CLADE_INK[Math.max(0, clades.indexOf(c)) % CLADE_INK.length];
  const fit6b = modelFit(json, measure, readout);

  const W = Math.min(width, 760);
  const H = 360;
  const M = { top: 16, right: 150, bottom: 46, left: 58 };
  const x = d3.scaleLinear().domain(rows.length ? d3.extent(rows, (r) => r.x) : [1, 8]).nice().range([M.left, W - M.right]);
  const yExt = rows.length ? d3.extent(rows, (r) => r.y) : [-2, 2];
  const y = d3.scaleLinear().domain(yExt).nice().range([H - M.bottom, M.top]);
  const ticks = COPY_TICKS.filter((c) => Math.log2(1 + c) >= x.domain()[0] && Math.log2(1 + c) <= x.domain()[1]);

  let body;
  if (!base || index.status === "missing") {
    body = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={notAvailable("EGFR dose files", "_cohort/egfr_dose/ is not exported for this dataset (srctools fe1_gos_staging.py)")} />;
  } else if (index.status === "loading" || (patient && !file[patient])) {
    body = <Text type="secondary">Loading the EGFR dose files…</Text>;
  } else if (!json) {
    body = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={notAvailable(`${patient}.json`, file[patient]?.status || "not found")} />;
  } else if (!rows.length) {
    body = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Not available (no cell has both this EGFR copy measure and this readout)" />;
  } else {
    body = (
      <>
        <svg width={W} height={H} role="img" aria-label={`${readout} against EGFR copies in ${patient}, one line per clade`}>
          <YAxis scale={y} x0={M.left} x1={W - M.right} title={residual ? `${readout} (residual z)` : `${readout} (z)`} ticks={5} />
          <XAxis scale={x} y0={H - M.bottom} values={ticks.map((c) => Math.log2(1 + c))} format={(v) => `${Math.round(2 ** v - 1)}`} title="EGFR copies (log2 scale)" />
          {rows.map((r) => (
            <circle key={r.cell} cx={x(r.x)} cy={y(r.y)} r={2.6} fill={color(r.clade)} fillOpacity={0.55} stroke="none">
              <title>{`${r.cell} · ${r.clade} · EGFR ${Math.round(r.copies)} copies · ${readout} ${r.y.toFixed(2)}`}</title>
            </circle>
          ))}
          {fits.map((f) => (
            <line key={f.clade} x1={x(f.x0)} x2={x(f.x1)} y1={y(f.intercept + f.slope * f.x0)} y2={y(f.intercept + f.slope * f.x1)} stroke={color(f.clade)} strokeWidth={2.2} />
          ))}
          {clades.map((c, i) => {
            const f = fits.find((ff) => ff.clade === c);
            const n = rows.filter((r) => r.clade === c).length;
            return (
              <g key={c} transform={`translate(${W - M.right + 14},${M.top + 8 + i * 20})`}>
                <rect width={10} height={10} y={-6} fill={color(c)} />
                <text x={16} dy="0.32em" fontSize={TYPE.tick} fill={INK.text}>{`${c} (n ${n})${f ? `: ${f.slope >= 0 ? "+" : ""}${f.slope.toFixed(2)}` : ""}`}</text>
              </g>
            );
          })}
        </svg>
        <Space direction="vertical" size={2} style={{ display: "flex" }}>
          <Text>
            {`Within-clade slope (lines above, pooled): ${Number.isFinite(within) ? `${within >= 0 ? "+" : ""}${within.toFixed(2)}` : "–"} SD per doubling of EGFR copies.`}
            {fit6b && ` Paper model (6b; library size, S/G2M, clade and co-amplified oncogene copies; carriers): ${fit6b.beta >= 0 ? "+" : ""}${fit6b.beta.toFixed(2)} SD per doubling, ${formatP(fit6b.p)}, n ${fit6b.n}.`}
          </Text>
        </Space>
      </>
    );
  }

  return (
    <Card
      size="small"
      style={{ marginTop: 12 }}
      title={<Space><DotChartOutlined />EGFR dose within clades</Space>}
      extra={
        <Space wrap size={10}>
          {index.status === "ok" && <Segmented size="small" value={patient} onChange={setPatient} options={index.patients} />}
          <Segmented size="small" value={readout} onChange={setReadout} options={DOSE_READOUTS} />
          <Select size="small" style={{ width: 250 }} value={measure} onChange={setMeasure} options={Object.entries(DOSE_MEASURES).map(([value, label]) => ({ value, label }))} />
          <Space size={4}><Switch size="small" checked={carriersOnly} onChange={setCarriersOnly} /><Text>Carriers (≥ 5 copies)</Text></Space>
          <Space size={4}><Switch size="small" checked={residual} onChange={setResidual} /><Text>Residual</Text></Space>
          <SvgExportButton containerRef={ref} name={`egfr-dose-${patient || "patient"}-${readout}`} />
        </Space>
      }
    >
      <div ref={ref}>{body}</div>
      <HintLine text="Each point is a tumor cell with matched DNA and RNA. x: EGFR copies on a log2 axis (default: copies of the graph nodes that carry both the EGFR promoter and its 3′ end, the paper's dose). y: the readout as a z-score within the tumor; Residual removes library size, S/G2M scores and co-amplified oncogene copies (clade is kept, so clade offsets stay visible). Colors: top-level clades of the paper tree, numbered by size; one least-squares line per clade. Read the slope inside each clade: the pooled box plot above mixes tumors and clades in each copy-number bin." />
    </Card>
  );
}
