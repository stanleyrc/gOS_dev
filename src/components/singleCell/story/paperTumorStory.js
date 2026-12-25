import React from "react";
import { useTranslation } from "react-i18next";
import { Card, Col, Row, Space, Typography } from "antd";
import { StoryButtons, StoryFigure, StoryParagraphs, StoryText } from "./paperStoryParts";
import { TYPE } from "../../../helpers/singleCell/plotTheme";

const { Title, Text, Link } = Typography;

/** What the paper uses this tumor for, with buttons to the cells and places behind each statement. */
export default function PaperTumorStory({ dataset, story, report }) {
  const { t } = useTranslation("common");
  const page = story?.tumors[report];
  if (!page) return null;
  const figures = page.findings.reduce((out, f) => (f.figure?.src && !out.some((x) => x.figure.id === f.figure.id) ? [...out, f] : out), []);
  const chapters = page.chapters.map((id) => story.chapters.find((c) => c.id === id)).filter(Boolean);
  const cohort = `${window.location.origin}${window.location.pathname}?${new URLSearchParams({ dataset: `${dataset.id}`, scview: "story" }).toString()}`;
  return (
    <Card size="small" data-testid="paper-tumor-story" style={{ marginBottom: 12 }}>
      <Row gutter={[32, 16]}>
        <Col xs={24} xl={figures.length ? 14 : 24}>
          <Title level={4} style={{ marginTop: 4, marginBottom: 2, maxWidth: 760 }}><StoryText>{page.headline}</StoryText></Title>
          {page.cells && <Text type="secondary" style={{ display: "block", fontSize: TYPE.label, marginBottom: 10 }}>{page.cells}</Text>}
          {page.findings.map((f, i) => (
            <div key={i} data-story-finding={i}>
              {f.title && <Title level={5} style={{ margin: "8px 0 4px", maxWidth: 760 }}><StoryText>{f.title}</StoryText></Title>}
              <StoryParagraphs text={f.text} />
              <StoryButtons buttons={f.buttons} datasetId={dataset.id} openReport={report} tumorName={page.name} />
            </div>
          ))}
          {chapters.length > 0 && (
            <Space size={[12, 4]} wrap style={{ marginTop: 4 }}>
              <Text type="secondary" style={{ fontSize: TYPE.label }}>{t("components.single-cell.story.in-paper")}</Text>
              {chapters.map((c) => <Link key={c.id} href={cohort} style={{ fontSize: TYPE.label }}><StoryText>{c.heading}</StoryText></Link>)}
            </Space>
          )}
        </Col>
        {figures.length > 0 && (
          <Col xs={24} xl={10}>
            <Space direction="vertical" size={16}>
              {figures.map((f) => <StoryFigure key={f.figure.id} dataset={dataset} figure={f.figure} width={460} />)}
            </Space>
          </Col>
        )}
      </Row>
    </Card>
  );
}
