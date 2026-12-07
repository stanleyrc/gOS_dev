import styled from "styled-components";

const Wrapper = styled.div`
  .ant-home-header-container {
    margin: 0px;
    background: white;
    border: 1px solid rgb(235, 237, 240);
    padding-bottom: 0px;
  }
  .chat-float-button {
    position: fixed;
    right: 24px;
    bottom: 24px;
    z-index: 100;
    width: 60px;
    height: 60px;
    font-size: 24px;
    transition: all 0.3s ease;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);

    &:hover {
      transform: scale(1.1);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
    }
  }
  .ant-home-content-container {
    margin: 24px;
    margin-top: -45.5px;
  }
  .ant-panel-container {
    margin-top: 24px;
    margin-botton: 24px;
  }
  .ant-panel-list-container {
    margin: 24px;
  }

  .filters-box .ant-form-item {
    margin-bottom: 10px;
  }
  /* left filter column (resizable) + content */
  .home-layout {
    display: flex;
    align-items: stretch;
    gap: 16px;
    min-width: 0;
  }
  .home-filters {
    position: relative;
    flex: 0 0 auto;
    min-width: 0;
  }
  .home-filters > .filters-box {
    min-width: 0;
  }
  .home-filters-resize {
    position: absolute;
    top: 0;
    right: -11px;
    width: 8px;
    height: 100%;
    cursor: col-resize;
    border-radius: 4px;
    z-index: 2;
  }
  .home-filters-resize:hover {
    background: var(--sc-accent-soft, rgba(22, 119, 255, 0.12));
  }
  .home-content {
    flex: 1 1 0;
    min-width: 0;
  }
  @media (max-width: 767px) {
    .home-layout {
      flex-direction: column;
    }
    .home-filters {
      width: 100% !important;
    }
    .home-filters-resize {
      display: none;
    }
  }
  /* filter labels wrap instead of being cut off; full name in the tooltip */
  .filters-box .ant-form-item-label > label {
    white-space: normal;
    height: auto;
    line-height: 1.3;
    overflow-wrap: break-word;
  }
  .filters-box .ant-collapse-header-text {
    white-space: normal;
    overflow-wrap: break-word;
  }
  .filters-box .filter-option-container {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .filters-box .filter-option-text {
    white-space: normal;
  }
  .data-type-badges {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .data-type-badge {
    margin: 0;
    font-size: 11.5px;
    line-height: 18px;
    padding: 0 6px;
    background: var(--sc-accent-soft, #e6f4ff);
    color: var(--sc-text, #1f1f1f);
  }
  .filters-box .ant-form-item-label {
    padding: 0px !important;
  }
  .filters-box .ant-card-head-title {
    min-width: 0;
    white-space: normal;
  }
  .filters-card-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .results-top-box,
  .results-bottom-box {
    margin: 24px 0px;
  }
  .results-top-box .order-selector-container {
    text-align: right;
  }

  .cohort-comparison-toolbar {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 12px;
  }
  .cohort-comparison-controls {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
  }
  .cohort-comparison-select-wrap {
    flex: 0 1 640px;
    min-width: 0;
  }
  .cohort-comparison-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .cohort-comparison-legend-swatch {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    display: inline-block;
    background: #4e79a7;
  }
  .cohort-comparison-legend-swatch.current {
    background: #999999;
  }

  .order-select {
    width: 340px;
    max-width: 100%;
  }

  .stats .ant-statistic-content-value,
  .stats .ant-statistic-content-suffix {
    font-size: 16px;
  }
  .case-report-card .ant-card-body {
    min-height: 120px;
  }
  .filters-collapse {
    margin-left: -12px;
  }
  .tags-container {
    width: 100%;
    align-items: stretch;
    margin-bottom: 10px;
  }
  .tags-container .ant-form-item {
    margin-bottom: 0;
  }
  .tags-container > .tags-operator-item.ant-form-item {
    flex: 0 0 76px;
  }
  .tags-container > .tags-cascader-item.ant-form-item {
    flex: 1 1 auto;
    min-width: 0;
  }
  .tags-operators-select {
    width: 100%;
    height: auto;
  }
  .tags-cascader {
    width: 100%;
  }
  .case-report-ellipsis-text {
    max-width: 150px;
    font-size: 16px;
  }
  /* datasets with scDefaults.cardWrap: case-list cards wrap their text instead of clipping it */
  .cards-wrap .case-report-ellipsis-text {
    max-width: none;
    overflow-wrap: anywhere;
  }
  .cards-wrap .case-report-card .ant-card-body {
    overflow-wrap: anywhere; /* long paths / ids in summaries break instead of widening the page (phone width) */
  }
  /* case-list cards: the title row wraps (names, tumor type and normalization tell the cards apart); the card grows */
  .cards-wrap .case-report-card > .ant-card-head {
    min-height: auto;
    padding-block: 6px;
  }
  .cards-wrap .case-report-card > .ant-card-head .ant-card-head-wrapper {
    align-items: flex-start;
  }
  .cards-wrap .case-report-card > .ant-card-head .ant-card-head-title {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    min-width: 0;
  }
  .cards-wrap .case-report-card .ant-card-meta-title,
  .cards-wrap .case-report-card .ant-card-meta-description,
  .cards-wrap .case-report-card .ant-typography-ellipsis,
  .cards-wrap .case-report-card .ant-typography-ellipsis-single-line {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
    -webkit-line-clamp: unset;
    overflow-wrap: anywhere;
  }
  /* summary lines (tags) are drawn as divider texts and code chips: let them wrap inside the card */
  .cards-wrap .case-report-card .ant-divider-horizontal.ant-divider-with-text {
    white-space: normal;
  }
  .cards-wrap .case-report-card .ant-divider-inner-text {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* long tags (e.g. a normalization label) and title items shrink and wrap instead of widening the card */
  .cards-wrap .case-report-card .ant-tag {
    white-space: normal;
    max-width: 100%;
    height: auto;
    overflow-wrap: anywhere;
  }
  .cards-wrap .case-report-card > .ant-card-head .ant-space,
  .cards-wrap .case-report-card > .ant-card-head .ant-space-item {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .cards-wrap .case-report-card .ant-typography code {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  /* Aggregations Panel Styles */
  .aggregation-panel-card {
    margin-top: 16px;
  }
  .aggregation-panel-header {
    margin-bottom: 16px;
  }
  .aggregation-field-selector {
    margin-bottom: 16px;
    display: flex;
    align-items: center;
  }
  .aggregation-loading {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 200px;
  }
  .aggregation-table-container {
    margin-top: 16px;
  }
  .aggregation-table-header {
    margin-bottom: 12px;
  }
  .aggregation-total-row {
    background-color: #fafafa;
  }

  /* Aggregations Visualization Styles */
  .aggregation-visualization-container {
    padding: 16px 0;
    min-height: 450px;
  }
  .aggregation-visualization-container .plot-container {
    overflow: visible;
  }
  .aggregation-visualization-container .ant-select {
    font-size: 12px;
  }
  .filter-slider-space {
    width: 100%;
  }
  .filter-slider-inputs {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 8px;
  }
  .filter-slider-input {
    display: flex;
    flex-direction: column;
    flex: 1;
  }
  .filter-slider-input-label {
    font-size: 12px;
    color: #666;
    margin-bottom: 4px;
    text-align: left;
  }
  .filter-slider-input .align-right {
    text-align: right;
  }
  .filter-slider-input:first-child {
    align-items: flex-start;
  }
  .filter-slider-input:last-child {
    align-items: flex-end;
    text-align: right;
  }
`;

export default Wrapper;
