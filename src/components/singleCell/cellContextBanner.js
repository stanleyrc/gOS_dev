import React, { useEffect, useMemo, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Alert, Button, Space, Tag, Typography } from "antd";
import { ApartmentOutlined } from "@ant-design/icons";
import datasetsActions from "../../redux/datasets/actions";
import settingsActions from "../../redux/settings/actions";
import {
  entryType,
  patientKeyOf,
  patientRecordFor,
} from "../../helpers/singleCell/cellFiles";
import useCellLabels from "./useCellLabels";

const { Text } = Typography;

// URL at page load (the app rewrites ?tab= as it navigates)
const INITIAL_LINK = (() => {
  try {
    const q = new URLSearchParams(window.location.search);
    return { tab: q.get("tab"), report: q.get("report") };
  } catch (error) {
    return {};
  }
})();

/** Shown on a single cell's report: which patient it belongs to, with a way back. */
export default function CellContextBanner() {
  const { t } = useTranslation("common");
  const cellLabels = useCellLabels();
  const dispatch = useDispatch();
  const metadata = useSelector((state) => state.CaseReport.metadata) || {};
  const caseId = useSelector((state) => state.CaseReport.id);
  const dataset = useSelector((state) => state.Settings.dataset);
  const records = useSelector(
    (state) =>
      state.CaseReports.manifestRecordsByDataset?.[dataset?.id] ||
      state.CaseReports.datafiles ||
      []
  );

  const own = useMemo(
    () => records.find((r) => `${r.caseReportId ?? r.pair}` === `${caseId}`) || {},
    [records, caseId]
  );
  const record = { ...own, ...metadata };
  const isCell = entryType(record) === "cell";
  // datasets whose "cells" are bulk samples (datasets.json: cellNoun, cloneLabel, bannerFields, cellDefaultTab)
  const defaultTab = dataset?.cellDefaultTab;
  const opened = useRef(null);
  useEffect(() => {
    if (!isCell || defaultTab == null || opened.current === caseId) return;
    opened.current = caseId;
    // a deep link (?report=<this cell>&tab=..) at page load keeps its tab; otherwise open on the default tab
    const linkedHere = INITIAL_LINK.tab && INITIAL_LINK.report === `${caseId}`;
    if (!linkedHere) dispatch(settingsActions.updateTab(`${defaultTab}`));
  }, [isCell, defaultTab, caseId, dispatch]);
  if (!isCell) return null;

  const patient = patientRecordFor(records, record);
  const patientCaseId = patient
    ? `${patient.caseReportId ?? patient.pair}`
    : patientKeyOf(record);
  const clone = record.clone_id;

  return (
    <Alert
      type="info"
      showIcon
      icon={<ApartmentOutlined />}
      style={{ marginBottom: 12 }}
      message={
        <Space wrap>
          <Text>{dataset?.cellNoun ? `${dataset.cellNoun} from patient` : t("components.single-cell.banner.cell-of")}</Text>
          <Text strong>{patientCaseId || t("components.single-cell.banner.unknown-patient")}</Text>
          <Text code>{cellLabels.full(caseId)}</Text>
          {clone != null && clone !== "" && (
            <Tag>{dataset?.cloneLabel ? `${dataset.cloneLabel}: ${clone}` : t("components.single-cell.banner.clone", { clone })}</Tag>
          )}
          {(dataset?.bannerFields || [])
            .filter((f) => record[f.key] != null && record[f.key] !== "")
            .map((f) => (
              <Tag key={f.key} color="blue">{`${f.label || f.key}: ${(f.values || {})[record[f.key]] || record[f.key]}`}</Tag>
            ))}
        </Space>
      }
      action={
        patientCaseId && dataset ? (
          <Button
            size="small"
            onClick={() => dispatch(datasetsActions.openCaseReport(dataset.id, patientCaseId))}
          >
            {t("components.single-cell.banner.open-patient")}
          </Button>
        ) : null
      }
    />
  );
}
