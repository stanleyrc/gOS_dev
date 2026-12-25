import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Button, Modal, Space, Tooltip, Typography } from "antd";
import { ArrowRightOutlined } from "@ant-design/icons";
import settingsActions from "../../../redux/settings/actions";
import singleCellActions from "../../../redux/singleCell/actions";
import { locationToDomains } from "../../../helpers/utility";
import { requestEvidence } from "../../../helpers/singleCell/evidenceFocus";
import { buttonHref, buttonLabel, buttonSteps, italicRuns } from "../../../helpers/singleCell/paperStory";
import { getOpenInNewTab } from "../../../helpers/singleCell/openInNewTab";
import { casePath } from "../../../redux/singleCell/loaders";
import { TYPE } from "../../../helpers/singleCell/plotTheme";

const { Paragraph, Text } = Typography;

/** Text with gene names in italics. */
export function StoryText({ children }) {
  return italicRuns(children).map((r, i) => (r.italic ? <em key={i}>{r.text}</em> : <React.Fragment key={i}>{r.text}</React.Fragment>));
}

export function StoryParagraphs({ text }) {
  return text.map((p, i) => (
    <Paragraph key={i} style={{ fontSize: TYPE.body, lineHeight: 1.6, marginBottom: 8, maxWidth: 760 }}>
      <StoryText>{p}</StoryText>
    </Paragraph>
  ));
}

/** Room above the drawing for the pinned header, tabs and gene navigation and for the column labels (px). */
const PINNED_ROOM = 360;

/** Scrolls to an element once it is drawn (the tab may still be mounting); gives up after 20 s or when the reader scrolls. */
export function scrollWhenReady(id, { tries = 80, toDrawing = false } = {}) {
  let left = tries;
  let stop = false;
  const cancel = () => {
    stop = true;
  };
  ["wheel", "touchstart", "keydown"].forEach((e) => window.addEventListener(e, cancel, { once: true, passive: true }));
  const step = () => {
    if (stop) return;
    const el = document.getElementById(id);
    // the drawing itself, below a card's title and controls: its first large canvas
    const drawing = toDrawing && el ? [...el.querySelectorAll("canvas")].find((c) => c.getBoundingClientRect().height > 200) : null;
    if (drawing) {
      const toPlot = () => !stop && drawing.isConnected && window.scrollBy({ top: drawing.getBoundingClientRect().top - PINNED_ROOM, behavior: "auto" });
      toPlot();
      [500, 1500].forEach((ms) => setTimeout(toPlot, ms)); // the navigation shrinks while it is pinned, which moves the page
    } else if (!toDrawing && el && el.getBoundingClientRect().height > 0) el.scrollIntoView({ behavior: "auto", block: "start" });
    else if (left > 0) {
      left -= 1;
      setTimeout(step, 250);
    }
  };
  setTimeout(step, 250);
}

/** Runs a button on the page of its own tumor. */
export function useStoryButtonRunner() {
  const dispatch = useDispatch();
  const chromoBins = useSelector((s) => s.Settings.chromoBins);
  return (button) =>
    buttonSteps(button).forEach(({ type, value }) => {
      if (type === "heatmap") dispatch(singleCellActions.updateHeatmapType(value));
      else if (type === "location") {
        try {
          dispatch(settingsActions.updateDomains(locationToDomains(chromoBins, value, { clampRanges: true })));
        } catch (e) {
          // unknown place in this reference: keep the current window
        }
      } else if (type === "select") dispatch(singleCellActions.updateSelection(value));
      else if (type === "walks") requestEvidence({ kind: "walks", patient: button.report, walks: value });
      else if (type === "color") requestEvidence({ kind: "umap", patient: button.report, field: value });
      else if (type === "show-heatmap") scrollWhenReady(value, { toDrawing: true });
      else if (type === "genes") requestEvidence({ kind: "dosage", patient: button.report, genes: value });
      else dispatch(settingsActions.updateTab(value));
    });
}

/** Buttons that open the cells and places a statement rests on. Each is a plain link, so it can be copied or opened in a tab. */
export function StoryButtons({ buttons, datasetId, openReport = null, tumorName = null }) {
  const run = useStoryButtonRunner();
  if (!buttons.length) return null;
  return (
    <Space size={[8, 8]} wrap style={{ margin: "2px 0 10px" }}>
      {buttons.map((b) => {
        const here = !b.view && openReport != null && `${openReport}` === b.report;
        const newTab = !here && getOpenInNewTab();
        const onClick = here
          ? (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              run(b);
            }
          : undefined;
        return (
          <Tooltip key={b.id} title={b.help ? <StoryText>{b.help}</StoryText> : null}>
            <Button size="small" data-story-button={b.id} href={buttonHref(b, datasetId, window.location.href)} target={newTab ? "_blank" : undefined} rel="noopener" onClick={onClick}>
              <span><StoryText>{buttonLabel(b, tumorName)}</StoryText></span>
              <ArrowRightOutlined />
            </Button>
          </Tooltip>
        );
      })}
    </Space>
  );
}

/** A figure page of the paper; click for the full size. Without a picture: one line that says so. */
export function StoryFigure({ dataset, figure, panels = "", width = 420 }) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const name = `${figure.label}${panels}`;
  if (!figure.src) {
    return <Text type="secondary" style={{ fontSize: TYPE.label }}>{t("components.single-cell.story.figure-pending", { figure: name })}</Text>;
  }
  const src = casePath(dataset, "_cohort", figure.src);
  return (
    <figure style={{ margin: 0, maxWidth: width }}>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Enlarge ${figure.label}`} style={{ padding: 0, border: "1px solid rgba(128,128,128,0.35)", background: "#fff", cursor: "zoom-in", display: "block", width: "100%" }}>
        <img src={src} alt={`${figure.label}. ${figure.title}`} loading="lazy" style={{ width: "100%", display: "block", aspectRatio: figure.ratio || undefined }} />
      </button>
      <figcaption>
        <Text type="secondary" style={{ fontSize: TYPE.label }}>
          {name}
          {figure.title ? <>. <StoryText>{figure.title}</StoryText></> : null}
        </Text>
      </figcaption>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} width="min(1200px, 96vw)" title={figure.label} destroyOnClose>
        <img src={src} alt={`${figure.label}. ${figure.title}`} style={{ width: "100%", background: "#fff" }} />
      </Modal>
    </figure>
  );
}
