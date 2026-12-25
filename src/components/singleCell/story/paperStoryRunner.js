import React, { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Alert } from "antd";
import usePaperStory from "./usePaperStory";
import { StoryText, useStoryButtonRunner } from "./paperStoryParts";
import { STORY_PARAM, linkedButton } from "../../../helpers/singleCell/paperStory";

/**
 * Carries out ?story=<button id> once its tumor has loaded, then takes it out of the address, so that a reload
 * keeps what the reader did since. Says in one line what was opened. Mounted once in the detail view.
 */
export default function PaperStoryRunner() {
  const { t } = useTranslation("common");
  const dataset = useSelector((s) => s.Settings.dataset);
  const { patient, loading, cells } = useSelector((s) => s.SingleCell);
  const report = patient?.caseReportId;
  const ready = Boolean(report) && !loading && (cells || []).length > 0;
  const { story } = usePaperStory(dataset);
  const run = useStoryButtonRunner();
  const latest = useRef(run);
  latest.current = run;
  const [opened, setOpened] = useState(null);
  useEffect(() => {
    if (!ready || !story) return undefined;
    const button = linkedButton(story, window.location.search, report);
    if (!button) return undefined;
    const timer = setTimeout(() => {
      latest.current(button);
      setOpened(button);
      const url = new URL(window.location.href);
      url.searchParams.delete(STORY_PARAM);
      window.history.replaceState(window.history.state, "", url.toString());
    }, 400);
    return () => clearTimeout(timer);
  }, [ready, story, report]);
  if (!opened || opened.report !== `${report}`) return null;
  return (
    <Alert
      type="info"
      closable
      onClose={() => setOpened(null)}
      style={{ position: "fixed", bottom: 12, left: 72, maxWidth: 900, zIndex: 20, boxShadow: "0 2px 10px rgba(0,0,0,0.25)" }} // stays in view: the page scrolls to the heatmap
      data-story-opened={opened.id}
      message={
        <>
          <strong><StoryText>{opened.label}</StoryText></strong>
          {". "}
          {opened.help ? <><StoryText>{opened.help}</StoryText>. </> : null}
          {opened.select.length ? `${t("components.single-cell.story.cells-selected", { count: opened.select.length })}` : ""}
        </>
      }
    />
  );
}
