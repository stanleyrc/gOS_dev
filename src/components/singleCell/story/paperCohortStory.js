import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Col, Divider, Empty, Row, Skeleton, Space, Typography } from "antd";
import usePaperStory from "./usePaperStory";
import { StoryButtons, StoryFigure, StoryParagraphs, StoryText, scrollWhenReady } from "./paperStoryParts";
import { CHAPTER_PARAM, tumorHref } from "../../../helpers/singleCell/paperStory";
import { getOpenInNewTab } from "../../../helpers/singleCell/openInNewTab";
import { TYPE } from "../../../helpers/singleCell/plotTheme";

const { Title, Text, Link } = Typography;

/** The cohort story: one chapter per Results section of the paper, in its order. */
export default function PaperCohortStory({ dataset }) {
  const { t } = useTranslation("common");
  const { status, story } = usePaperStory(dataset);
  const ready = Boolean(story);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get(CHAPTER_PARAM);
    if (ready && id) scrollWhenReady(`story-${id}`);
  }, [ready]);
  if (status === "loading") return <Skeleton active />;
  if (!story) return <Empty description={t("components.single-cell.story.none")} />;
  const target = getOpenInNewTab() ? "_blank" : undefined;
  const tumorLink = (r) => (
    <Link key={r} href={tumorHref(r, dataset.id, window.location.href)} target={target} rel="noopener" data-story-tumor={story.tumors[r].name}>
      {story.tumors[r].name}
    </Link>
  );
  return (
    <div data-testid="paper-cohort-story">
      <Title level={3} style={{ margin: "4px 0 12px" }}>{story.title}</Title>
      <Space size={12} wrap style={{ marginBottom: 4 }}>
        <Text type="secondary">{t("components.single-cell.story.tumor-pages")}</Text>
        {Object.keys(story.tumors).map(tumorLink)}
      </Space>
      {story.chapters.map((c, i) => {
        const above = c.figure?.src && story.chapters.slice(0, i).some((x) => x.figure?.id === c.figure.id);
        return (
          <section key={c.id} id={`story-${c.id}`} data-story-chapter={c.id}>
            <Divider style={{ margin: "20px 0 16px" }} />
            <Row gutter={[32, 16]}>
              <Col xs={24} xl={13}>
                <Title level={4} style={{ marginTop: 0, maxWidth: 760 }}><StoryText>{c.heading}</StoryText></Title>
                {c.question && <Text type="secondary" style={{ display: "block", fontSize: TYPE.body, marginBottom: 8, maxWidth: 760 }}><StoryText>{c.question}</StoryText></Text>}
                <StoryParagraphs text={c.text} />
                <StoryButtons buttons={c.buttons} datasetId={dataset.id} />
                {c.figure && !c.figure.src && <div style={{ marginTop: 8 }}><StoryFigure dataset={dataset} figure={c.figure} panels={c.panels} /></div>}
                {above && <Text type="secondary" style={{ display: "block", fontSize: TYPE.label }}>{t("components.single-cell.story.figure-above", { figure: `${c.figure.label}${c.panels}` })}</Text>}
              </Col>
              {c.figure?.src && !above && (
                <Col xs={24} xl={11}>
                  <StoryFigure dataset={dataset} figure={c.figure} panels={c.panels} width={560} />
                </Col>
              )}
            </Row>
          </section>
        );
      })}
    </div>
  );
}
