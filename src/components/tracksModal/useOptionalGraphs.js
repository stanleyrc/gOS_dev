import { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { tryGet } from "../../redux/singleCell/loaders";
import { dataToGenome } from "../../helpers/utility";

// Optional extra graph tracks of a case report, drawn under the main genome graph when the file exists
// (e.g. aa_graph.json = AmpliconArchitect amplicon graph, written for the bulk AML ecDNA dataset).
export const OPTIONAL_GRAPHS = [{ key: "aa", filename: "aa_graph.json", title: "AmpliconArchitect amplicon graph (AA segment copy number)" }];

/** Loaded optional graphs of the open case report: [{ key, filename, title, data }] (missing files are left out). */
export default function useOptionalGraphs() {
  const dataset = useSelector((state) => state.Settings.dataset);
  const chromoBins = useSelector((state) => state.Settings.chromoBins);
  const id = useSelector((state) => state.CaseReport.id);
  const [graphs, setGraphs] = useState([]);
  useEffect(() => {
    let live = true;
    setGraphs([]);
    if (!dataset?.dataPath || !id || !chromoBins) return undefined;
    Promise.all(
      OPTIONAL_GRAPHS.map((g) =>
        tryGet(`${dataset.dataPath}${id}/${g.filename}`).then((r) =>
          r.status === "ok" && r.data?.intervals?.length ? { ...g, data: dataToGenome(r.data, chromoBins) } : null
        )
      )
    ).then((res) => live && setGraphs(res.filter(Boolean)));
    return () => {
      live = false;
    };
  }, [dataset, id, chromoBins]);
  return graphs;
}
