import styled from "styled-components";

const Wrapper = styled.div`
  .tier-selector {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }

  .tier-selector-button {
    appearance: none;
    border: 0;
    background: transparent;
    padding: 0;
    display: inline-flex;
    align-items: center;
    opacity: 0.45;
    cursor: pointer;
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .tier-selector-button:hover,
  .tier-selector-button:focus-visible {
    opacity: 0.8;
    transform: scale(1.1);
  }

  .tier-selector-button:focus-visible {
    border-radius: 50%;
    outline: 2px solid #1677ff;
    outline-offset: 2px;
  }

  .filtered-events-header-text {
    max-width: 160px;
    display: block;
    white-space: nowrap;
  }

  .filtered-events-header-cell {
    max-width: 160px;
    white-space: nowrap;
  }

  .filtered-events-detail-link.ant-btn {
    display: flex;
    justify-content: flex-start;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    text-align: left;
  }

  .filtered-events-detail-content {
    display: flex;
    flex: 1;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    gap: 4px;
  }

  .filtered-events-detail-content .ant-avatar {
    flex: none;
  }

  .filtered-events-detail-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filtered-events-location-cell {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .filtered-events-location-link.ant-btn {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .filtered-events-location-copy-button.ant-btn {
    flex: none;
    width: 24px;
    min-width: 24px;
    height: 24px;
    padding: 0;
    color: rgba(0, 0, 0, 0.45);
    opacity: 0;
    pointer-events: none;
    transition: color 0.2s, opacity 0.2s;
  }

  .filtered-events-event-row:hover
    .filtered-events-location-copy-button.ant-btn,
  .filtered-events-location-copy-button.ant-btn:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }

  .filtered-events-location-copy-button.ant-btn:hover,
  .filtered-events-location-copy-button.ant-btn:focus-visible {
    color: #1677ff;
  }

  /* Like read messages: subdued cells, not opacity on the whole row/controls. */
  .ant-table .ant-table-tbody > tr.filtered-events-event-reviewed > td {
    background: #f5f5f5;
    color: #595959;
  }

  .filtered-events-event-reviewed .ant-typography:not(a) {
    color: #595959;
  }

  .ant-table .ant-table-tbody > tr.filtered-events-event-current > td {
    background: #e6f4ff;
  }

  .ant-table .ant-table-tbody > tr.filtered-events-event-current > td:first-child {
    box-shadow: inset 3px 0 #1677ff;
  }

  .filtered-events-variant-cell {
    max-width: 200px;
  }

  .filtered-events-location-cell-wrapper {
    max-width: 260px;
  }

  .filtered-events-ellipsis-text {
    display: block;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .filtered-events-column-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
  }

  .ant-table-thead th.ant-table-column-has-sorters {
    cursor: default;
  }

  .ant-table-thead th[draggable="true"] {
    cursor: grab;
  }

  .ant-table-column-sorters {
    cursor: inherit;
    min-width: 0;
  }

  .ant-table-filter-trigger {
    flex: none;
  }

  /* AntD's full-header hit area otherwise covers the chevron button. */
  .ant-table-column-sorters::after {
    content: none;
  }

  .filtered-events-column-title {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .filtered-events-column-title-text {
    display: block;
    /* Keep a wide glyph plus the ellipsis visible as a hover target. */
    min-width: 2em;
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filtered-events-pin-control {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: rgba(0, 0, 0, 0.45);
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.2s;
  }

  .ant-table-thead th:hover .filtered-events-pin-control,
  .filtered-events-pin-control:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }

  .filtered-events-pin-control[aria-pressed="true"],
  .filtered-events-pin-control:hover {
    color: #1677ff;
  }

  .filtered-events-pin-control:focus-visible {
    outline: 2px solid #1677ff;
    outline-offset: 1px;
  }

  .filtered-events-sort-control {
    appearance: none;
    border: 0;
    background: transparent;
    padding: 6px;
    line-height: 1;
    cursor: pointer;
    flex: none;
    border-radius: 4px;
  }

  .filtered-events-sort-control:hover {
    background: rgba(0, 0, 0, 0.06);
  }

  .filtered-events-sort-control:focus-visible {
    outline: 2px solid #1677ff;
    outline-offset: 1px;
  }

  .ant-table-thead th.filtered-events-column-drop-target {
    box-shadow: inset 3px 0 #1677ff;
    background: #e6f4ff;
  }

  .filtered-events-resizable-header {
    position: relative;
    overflow: visible;
    background-clip: padding-box;
  }

  .filtered-events-resize-handle {
    position: absolute;
    top: 0;
    right: -5px;
    bottom: 0;
    z-index: 2;
    width: 10px;
    cursor: col-resize;
    touch-action: none;
    user-select: none;
  }

  /* Keep a pinned header's handle inside its cell so the next sticky
     header cannot cover the hit target with its own stacking context. */
  .ant-table-cell-fix-left .filtered-events-resize-handle {
    right: 0;
  }

  .filtered-events-resize-handle::after {
    position: absolute;
    top: 25%;
    right: 4px;
    bottom: 25%;
    width: 1px;
    background: rgba(0, 0, 0, 0.2);
    content: "";
    transition: background 0.2s ease;
  }

  .filtered-events-resize-handle:hover::after {
    background: #1677ff;
  }

  .table-container {
    .ant-table {
      .ant-table-container {
        .ant-table-body,
        .ant-table-content {
          overflow-x: scroll !important;
          scrollbar-gutter: stable;
          /* Non-auto values override the WebKit rules in newer Chromium. */
          scrollbar-width: auto;
          scrollbar-color: auto;

          /* Explicit dimensions opt out of macOS overlay auto-hiding. A stable
             gutter alone does not keep an overlay scrollbar visible at rest. */
          &::-webkit-scrollbar {
            width: 12px;
            height: 12px;
          }

          &::-webkit-scrollbar-track,
          &::-webkit-scrollbar-corner {
            background: #f0f0f0;
          }

          &::-webkit-scrollbar-thumb {
            background: #8c8c8c;
            border: 2px solid #f0f0f0;
            border-radius: 6px;
          }

          &::-webkit-scrollbar-thumb:hover {
            background: #595959;
          }
        }

        .ant-table-body {
          overflow-y: scroll !important;
        }
      }
    }
  }
  .site-page-header {
    background: white;
    padding: 16px 0px;
    margin: 0px 24px;
    .site-page-content {
      margin-bottom: 24px;
    }
    .aligned-center {
      display: inline-flex;
      align-items: center;
    }
    .ant-pro-page-container-row {
      display: flex;
      width: 100%;
    }
    .ant-pro-page-container-content,
    .ant-pro-page-container-main .ant-pro-page-container-title {
      flex: auto;
      width: 100%;
    }
    .ant-page-header-content {
      padding-top: 6px;
    }
    .page-header-content {
      display: flex;
    }
    .page-header-content .avatar-content {
      flex: 0 1 72px;
    }
    .page-header-content .content-patient {
      position: relative;
      top: 4px;
      flex: 1 1 auto;
      margin-left: 24px;
      color: rgba(0, 0, 0, 0.45);
      line-height: 22px;
    }
    .page-header-content .avatar-content > span {
      display: block;
      width: 72px;
      height: 72px;
      border-radius: 72px;
      border: 1px solid #013159;
      background: rgba(193, 173, 148, 0.33);
    }
    .ant-avatar > img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .page-header-content .content-patient .content-patient-title {
      margin-bottom: 12px;
      color: rgba(0, 0, 0, 0.85);
      font-weight: 500;
      font-size: 20px;
      line-height: 28px;
    }
    .ant-pro-page-container-main .ant-pro-page-container-extraContent {
      min-width: 242px;
      margin-left: 88px;
      text-align: right;
    }
    .extra-content {
      zoom: 1;
      float: right;
      white-space: nowrap;
    }
    .extra-content .stat-item {
      position: relative;
      display: inline-block;
      padding: 0 32px;
    }
    .extra-content .stat-item:after {
      position: absolute;
      top: 8px;
      right: 0;
      width: 1px;
      height: 40px;
      background-color: #f0f0f0;
      content: "";
    }
  }
  .editable-field .ant-input-textarea {
    margin-top: 8px;
  }
  .notes-collapse {
    margin-bottom: 12px;
  }
  .notes-header {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    width: 100%;
    gap: 8px;
  }
  .notes-header-title {
    font-weight: 500;
  }
  .notes-empty {
    color: rgba(0, 0, 0, 0.45);
    font-style: italic;
  }
  .notes-header .edit-btn {
    margin-left: 8px;
    border: 0;
    background: transparent;
    color: rgba(0, 0, 0, 0.45);
    cursor: pointer;
    padding: 0;
  }
  .notes-header .edit-btn:hover {
    color: #1890ff;
  }
  .notes-view {
    background: #fafafa;
    border: 1px solid #f0f0f0;
    border-radius: 6px;
    padding: 8px 12px;
  }

  .preview-btn,
  .import-btn,
  .export-btn {
    margin-bottom: 16px;
  }

  .preview-btn {
    margin-right: 16px;
  }

  .reset-filters-btn {
    float: right;
    margin-bottom: 16px;
  }

  .reset-state-btn {
    margin-bottom: 16px;
  }

  /* ---- compact restyle: denser rows, zebra striping, quieter header, sticky header ---- */
  .table-container .ant-table-small .ant-table-thead > tr > th {
    background: #fafafa;
    font-size: 12px;
    font-weight: 600;
    color: #595959;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    padding: 6px 8px;
    border-bottom: 2px solid #e8e8e8;
    position: sticky;
    top: 0;
    z-index: 2;
  }
  .table-container .ant-table-small .ant-table-tbody > tr > td {
    padding: 5px 8px;
    font-size: 13px;
    line-height: 1.3;
    border-bottom: 1px solid #f5f5f5;
  }
  .table-container .ant-table-small .ant-table-tbody > tr:nth-child(even) > td {
    background: #fcfcfc;
  }
  .table-container .ant-table-small .ant-table-tbody > tr:hover > td {
    background: #f0f5ff;
  }
  .table-container .ant-table-small .ant-table-tbody > tr > td .ant-btn-link {
    padding: 0;
    height: auto;
    font-size: 13px;
  }
  .table-container .ant-table-small .ant-tag {
    margin-inline-end: 4px;
    font-size: 11px;
    line-height: 18px;
    padding-inline: 5px;
  }
  .table-container .ant-pagination {
    margin: 10px 0 4px;
  }
  html[data-theme="dark"] & .table-container .ant-table-small .ant-table-thead > tr > th {
    background: #1f1f1f;
    color: #bfbfbf;
    border-bottom-color: #303030;
  }
  html[data-theme="dark"] & .table-container .ant-table-small .ant-table-tbody > tr:nth-child(even) > td {
    background: #181818;
  }
  html[data-theme="dark"] & .table-container .ant-table-small .ant-table-tbody > tr:hover > td {
    background: #1d2a3f;
  }
`;

export default Wrapper;
