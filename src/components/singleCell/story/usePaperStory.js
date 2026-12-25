import { useEffect, useState } from "react";
import { casePath, tryGet } from "../../../redux/singleCell/loaders";
import { hasPaperStory, normalizePaperStory } from "../../../helpers/singleCell/paperStory";

// <dataPath>_cohort/paper_story.json, fetched once per dataset
const cache = new Map();

function load(dataset) {
  const key = `${dataset.dataPath}`;
  if (!cache.has(key)) {
    const promise = tryGet(casePath(dataset, "_cohort", "paper_story.json")).then((r) => (r.status === "ok" ? normalizePaperStory(r.data) : null));
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return cache.get(key);
}

/** { status: "off" | "loading" | "ok" | "none", story }; "off" for datasets without scDefaults.paperStory. */
export default function usePaperStory(dataset) {
  const on = hasPaperStory(dataset);
  const [state, setState] = useState({ status: on ? "loading" : "off", story: null });
  useEffect(() => {
    if (!on) {
      setState({ status: "off", story: null });
      return undefined;
    }
    let active = true;
    setState((s) => (s.status === "ok" ? s : { status: "loading", story: null }));
    load(dataset)
      .then((story) => active && setState({ status: story ? "ok" : "none", story }))
      .catch(() => active && setState({ status: "none", story: null }));
    return () => {
      active = false;
    };
  }, [dataset, on]);
  return state;
}
