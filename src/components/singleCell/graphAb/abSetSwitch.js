import React, { useEffect, useState } from "react";
import { Button, Space, Typography } from "antd";
import { casePath, tryGet } from "../../../redux/singleCell/loaders";
import { AB_FILE, graphSets, reportSearch } from "../../../helpers/singleCell/graphAb";

const { Text } = Typography;

/** Links between the two refits of a tumor (two reports); the window, the selected cells and the checkboxes go along. */
export default function AbSetSwitch({ dataset, report }) {
  const [found, setFound] = useState({});
  const other = graphSets(report).find((s) => !s.current).report;
  useEffect(() => {
    let alive = true;
    tryGet(`${casePath(dataset, other, AB_FILE)}?t=${Date.now()}`).then((r) => alive && setFound({ [other]: r.status === "ok" }));
    return () => {
      alive = false;
    };
  }, [dataset, other]);
  return (
    <Space size={6} wrap data-ab-sets>
      <Text type="secondary">Graph B from</Text>
      {graphSets(report).map((s) =>
        s.current ? (
          <Button key={s.key} size="small" type="primary" data-ab-set={s.key}>{s.name}</Button>
        ) : (
          <Button key={s.key} size="small" disabled={!found[s.report]} data-ab-set={s.key} onClick={() => window.location.assign(`${window.location.pathname}${reportSearch(window.location.search, s.report)}`)}>
            {`${s.name}${found[s.report] === false ? ": not available yet" : ""}`}
          </Button>
        )
      )}
    </Space>
  );
}
