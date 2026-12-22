import { useEffect, useMemo, useState } from "react";
import { casePath, loadCellTrack, tryGet } from "../../../redux/singleCell/loaders";
import { AB_FILE, combineBins, decodeU16, layerReader, parseGraphAb } from "../../../helpers/singleCell/graphAb";
import { clipLongBranches, layoutTree, longBranchCap, parseNewick } from "../../../helpers/singleCell/newick";

const LAYERS = ["A", "B"];

/**
 * The A/B files of a report: { status: "loading" | "ok" | "missing" | "error", error, ab, tree, rows, level, windows,
 * mats }. graph_ab.json is always read fresh; the other files carry its time stamp in the URL, so a rerun of the
 * exporter shows after a reload.
 */
export function useGraphAb(dataset, report) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    if (!dataset || !report) return undefined;
    let alive = true;
    setState({ status: "loading" });
    (async () => {
      const path = (f) => casePath(dataset, report, f);
      const main = await tryGet(`${path(AB_FILE)}?t=${Date.now()}`);
      if (main.status !== "ok") return { status: main.status, error: main.error?.message };
      const ab = parseGraphAb(main.data);
      const v = `?v=${encodeURIComponent(ab.updated)}`;
      const need = async (f, opt) => {
        const r = await tryGet(`${path(f)}${v}`, opt);
        if (r.status !== "ok") throw new Error(`${f}: ${r.status === "missing" ? "file not found" : r.error?.message || "not readable"}`);
        return r.data;
      };
      const [nwk, binned, wins] = await Promise.all([
        tryGet(path("tree.nwk"), { responseType: "text" }),
        need("ab/cn_binned.json"),
        tryGet(`${path("ab/windows.json")}${v}`),
      ]);
      if (nwk.status !== "ok") throw new Error("tree.nwk: not readable");
      const level = binned.levels["100kb"];
      const windows = wins.status === "ok" ? wins.data.windows || [] : [];
      const matrix = (f, nBins) => need(`ab/${f}`, { responseType: "arraybuffer" }).then((b) => decodeU16(b, binned.cells.length, nBins));
      const mats = Object.fromEntries(
        await Promise.all(
          LAYERS.map(async (k) => {
            const [genome, ...fine] = await Promise.all([matrix(level.files[k], level.n_bins), ...windows.map((w) => matrix(w.files[k], w.n_bins))]);
            return [k, { genome, windows: fine }];
          })
        )
      );
      const tree = layoutTree(parseNewick(nwk.data));
      // long branches are shortened with a break mark, as on the main tree
      return { status: "ok", ab, tree: clipLongBranches(tree, longBranchCap(tree)), rows: binned.cells, level, windows, mats };
    })()
      .catch((e) => ({ status: "error", error: e?.message || `${e}` }))
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [dataset, report]);
  return state;
}

/** Display bins and one (matrix row, bin) -> CN reader per layer. */
export function useAbMatrix(data, chromoBins) {
  return useMemo(() => {
    if (data.status !== "ok" || !chromoBins || !Object.keys(chromoBins).length) return null;
    const bins = combineBins(data.level, data.windows, chromoBins);
    const read = Object.fromEntries(LAYERS.map((k) => [k, layerReader(bins, data.mats[k], data.level.n_bins, data.windows)]));
    return { bins, read };
  }, [data, chromoBins]);
}

/** Graph files of the shown cells and their shared coverage: { [cellId]: { A, B, coverage } }, each { status, data }. */
export function useAbCells(dataset, report, ab, cellIds, chromoBins) {
  const [store, setStore] = useState({});
  useEffect(() => setStore({}), [dataset, report, ab]);
  const key = cellIds.join("|");
  useEffect(() => {
    if (!ab || !chromoBins) return undefined;
    let alive = true;
    const put = (id, k, r) => alive && setStore((s) => ({ ...s, [id]: { ...(s[id] || {}), [k]: r } }));
    cellIds.forEach((id) => {
      const c = ab.cells.get(id);
      if (!c) return;
      LAYERS.forEach((k) => {
        if (store[id]?.[k]) return;
        if (!c[k]?.file) put(id, k, { status: "missing" });
        else tryGet(`${casePath(dataset, report, c[k].file)}?v=${encodeURIComponent(ab.updated)}`).then((r) => put(id, k, r));
      });
      if (!store[id]?.coverage) loadCellTrack(dataset, id, "coverage", chromoBins).then((r) => put(id, "coverage", r.status === "ok" ? { status: "ok", data: { x: r.data.dataPointsX, y: r.data.dataPointsY1 } } : r));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ab, dataset, report, chromoBins]);
  return store;
}
