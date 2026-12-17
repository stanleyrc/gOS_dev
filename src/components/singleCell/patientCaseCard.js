import { cardName } from "../../helpers/homeTabLabel";
import { datasetFeature } from "../../helpers/datasetFeatures";
import { cardFullText, normalizationNoteOf, normalizationOf } from "../../helpers/coverageNormalization";
import React, { useEffect, useMemo, useState } from "react";
import { Card, Space, Tag, Tooltip, Typography } from "antd";
import { casePath, tryGet } from "../../redux/singleCell/loaders";
import useCohortExport from "./cohort/useCohortExport";
import { cardTmb, cardVignette, cloneList, keyDrivers, treeSource, tumourClones } from "../../helpers/singleCell/patientCard";
import { driverHref, linkClick } from "../../helpers/singleCell/driverLink";
import useTsgBadges from "./cohort/useTsgBadges";
import TsgBadgeRow from "./cohort/tsgBadgeRow";
import useClinicalAssays from "./clinical/useClinicalAssays";
import ClinicalStrip from "./clinical/clinicalStrip";

const { Text } = Typography;
const eventsCache = new Map();
const loadEvents = (dataset, pair) => {
  const key = `${dataset.dataPath}|${pair}`;
  if (!eventsCache.has(key)) {
    const p = tryGet(casePath(dataset, pair, "filtered.events.json")).then((r) => (r.status === "ok" && Array.isArray(r.data) ? r.data : null));
    p.catch(() => eventsCache.delete(key));
    eventsCache.set(key, p);
  }
  return eventsCache.get(key);
};

const NA = ({ why }) => <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>{`not available (${why})`}</Text>;

function Stat({ label, children, tip }) {
  return (
    <Tooltip title={tip} placement="top">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: "var(--sc-muted, #8c8c8c)", textTransform: "uppercase", letterSpacing: 0.3 }}>{label}</div>
        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>{children}</div>
      </div>
    </Tooltip>
  );
}

/**
 * Compact home-page card for a single-cell patient: cells, clones, tree source, TMB, RNA cells, key drivers and a
 * one-line headline. Replaces the bulk-WGS card (SV count, TMB, coverage, purity/ploidy are all N/A here).
 */
function SingleCellPatientCard({ record, dataset, onClick, extraTitle = null }) {
  const pair = record.caseReportId || record.pair;
  // The clinical exports (_cohort/clinical_assays.json, clinical_recovery.json) are keyed by the bare patient
  // id (BWH69), while `pair` here is the versioned report id (BWH69_v7d5_c11, BWH69_v7d5_c11_c14A). Looking
  // them up by `pair` missed every patient, so sex / age / location / MGMT and the whole clinical report read
  // "not available" even though the exports carry all nine patients.
  const patientId = record.patient || record.patient_id || pair;
  const vig = useCohortExport(dataset, "vignettes.json");
  const tmbDoc = useCohortExport(dataset, "tmb.json");
  const clinical = useClinicalAssays(dataset);
  const [events, setEvents] = useState(undefined);
  useEffect(() => {
    let live = true;
    if (!dataset?.dataPath) return undefined;
    loadEvents(dataset, pair).then((e) => live && setEvents(e)).catch(() => live && setEvents(null));
    return () => {
      live = false;
    };
  }, [dataset, pair]);

  const clones = useMemo(() => cloneList(record), [record]);
  const tumour = tumourClones(clones);
  const tree = treeSource(record);
  // cohort exports are keyed by the patient (BWH69), report ids carry a version (BWH69_v7d5_c11): try both
  const patientName = record.patient || cardName({ ...record, entry_type: "patient" });
  const v = useMemo(() => cardVignette(vig.data, pair) || cardVignette(vig.data, patientName), [vig.data, pair, patientName]);
  const tmb = useMemo(() => cardTmb(tmbDoc.data, pair) || cardTmb(tmbDoc.data, patientName), [tmbDoc.data, pair, patientName]);
  const drivers = useMemo(() => keyDrivers(events, 3), [events]);
  const tsg = useTsgBadges(dataset, pair, events);
  const normalFromClones = clones.filter((c) => /^normal$/i.test(c.name)).reduce((s, c) => s + c.n, 0);
  const nCells = record.cell_count ?? v?.nCells;
  const nNormal = v?.nNormal ?? normalFromClones;
  const nTumor = v?.nTumor ?? (nCells != null ? nCells - nNormal : null);

  return (
    <Card
      className="case-report-card sc-patient-card"
      hoverable
      onClick={onClick}
      variant="borderless"
      size="small"
      style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}
      styles={{ body: { flex: 1, display: "flex", flexDirection: "column", gap: 10, minWidth: 0 } }}
      title={
        <Space size={8} wrap style={{ rowGap: 2 }} title={cardFullText(record, cardName({ ...record, entry_type: "patient" }))}>
          <Tooltip title={pair}><Text strong style={{ fontSize: 16 }}>{cardName({ ...record, entry_type: "patient" })}</Text></Tooltip>
          <Text type="secondary">{[record.tumor_type, record.disease, record.primary_site].filter(Boolean).filter((x, i, a) => a.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i).join(" · ")}</Text>
          {normalizationOf(record) && (
            <Tooltip title={normalizationNoteOf(record) || "Coverage normalization"}>
              <Tag style={{ marginInlineEnd: 0 }} data-testid="card-normalization">{normalizationOf(record)}</Tag>
            </Tooltip>
          )}
          {extraTitle}
        </Space>
      }
    >
      {v?.headline ? (
        <Tooltip title={v.headline.text} overlayStyle={{ maxWidth: 520 }}>
          <div style={{ fontSize: 14, lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: datasetFeature(dataset, "cardWrap") ? 3 : 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            <Text strong>{v.headline.short}</Text>
            <Text type="secondary">{`: ${v.headline.text}`}</Text>
          </div>
        </Tooltip>
      ) : vig.status === "loading" ? null : (
        <NA why="no vignette headline for this patient" />
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "8px 12px" }}>
        <Stat label="Cells" tip={`${nTumor ?? "?"} tumor, ${nNormal ?? "?"} normal`}>
          {nCells ?? "n/a"} <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>{nTumor != null ? `${nTumor} T / ${nNormal} N` : ""}</Text>
        </Stat>
        <Stat label="Clones" tip={tumour.length ? tumour.map((c) => `${c.name}: ${c.n} cells`).join("\n") : undefined}>
          {tumour.length ? <span style={{ cursor: "help" }}>{tumour.length}</span> : <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>none called</Text>}
        </Stat>
        <Stat label="TMB" tip="Median per-cell mutations per Mb (single-cell, QC-corrected); _cohort/tmb.json">
          {tmb ? <>{tmb.value.toFixed(2)}<Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}> /Mb{tmb.noisy ? " (noisy)" : ""}</Text></> : <NA why="no SNV calls for this patient yet" />}
        </Stat>
        <Stat label="RNA cells" tip="Cells with matched single-cell RNA">
          {v?.nRna != null ? v.nRna : <NA why="vignettes.json" />}
        </Stat>
      </div>
      <ClinicalStrip assays={clinical.assays} recovery={clinical.recovery} patient={patientId} status={clinical.status} compact />
      <div>
        <div style={{ fontSize: 12, color: "var(--sc-muted, #8c8c8c)", textTransform: "uppercase", letterSpacing: 0.3 }}>Key drivers (tier 1)</div>
        {events === undefined ? null : drivers.length ? (
          <Space size={[4, 4]} wrap style={{ marginTop: 2 }}>
            {drivers.map((d) => (
              <Tooltip key={`${d.label} ${d.cls}`} title={`${Math.round(100 * d.fraction)}% of tumor cells. Click to open it in ${pair} (Drivers layer); Cmd / Ctrl-click for a new tab.`}>
                <a href={driverHref(pair, d.event)} onClick={linkClick}>
                  <Tag color="volcano" style={{ margin: 0, fontSize: 13, cursor: "pointer" }}>{`${d.label} ${d.cls}`}</Tag>
                </a>
              </Tooltip>
            ))}
          </Space>
        ) : (
          <div><NA why={events === null ? "filtered.events.json" : "no tier-1 event"} /></div>
        )}
      </div>
      <TsgBadgeRow patient={pair} tsg={tsg} />
      <div style={{ marginTop: "auto" }}>
        <Tooltip title={tree.file ? `${tree.file}${tree.noSnvs ? ": no SNVs on this tree yet; it will be replaced by the genotyping-pipeline tree" : ""}` : undefined}>
          <Tag color={tree.kind === "current" ? "green" : tree.kind === "older" ? "gold" : "default"} style={{ margin: 0 }}>
            {tree.kind === "current" ? "Tree: included" : tree.kind === "older" ? `Tree: older${tree.noSnvs ? ", no SNVs yet" : ""}` : "Tree: not available"}
          </Tag>
        </Tooltip>
      </div>
    </Card>
  );
}

/** Card of a non-cohort sample (droplet Hi-C cell lines): name, data label and summary only; no patient exports. */
function SampleCard({ record, dataset, onClick, extraTitle = null }) {
  // the dataset's source label (datasets.json sourceLabel, e.g. a citation) replaces the generic data label in the summary too
  const lines = `${record.summary || ""}`.split("\n").filter(Boolean).map((l) => (dataset?.sourceLabel && record.data_label ? l.replace(record.data_label, dataset.sourceLabel) : l));
  return (
    <Card className="case-report-card sc-patient-card" hoverable onClick={onClick} variant="borderless" size="small" style={{ flex: 1 }}
      title={<Space size={6} wrap title={cardFullText(record, cardName(record))}><Tooltip title={record.pair}><Text strong style={{ fontSize: 16 }}>{cardName(record)}</Text></Tooltip>{extraTitle}</Space>}>
      {(dataset?.sourceLabel || record.data_label) && <Tag color="gold" style={{ marginBottom: 6 }}>{dataset?.sourceLabel || record.data_label}</Tag>}
      {record.disease && <div><Text type="secondary">{record.disease}</Text></div>}
      {lines.slice(1).map((l) => <div key={l}><Text style={{ fontSize: 13 }}>{l}</Text></div>)}
    </Card>
  );
}

export default function PatientCaseCard(props) {
  const types = [].concat(props.record?.data_type || []);
  if (types.some((t) => /hic/i.test(`${t}`))) return <SampleCard {...props} />;
  return <SingleCellPatientCard {...props} />;
}
