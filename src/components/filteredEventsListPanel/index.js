import { Component } from "react";
import { createPortal } from "react-dom";
import { withTranslation } from "react-i18next";
import { withRouter } from "react-router-dom";
import handleViewport from "react-in-viewport";
import { connect } from "react-redux";
import {
  Table,
  Button,
  Row,
  Col,
  Segmented,
  Skeleton,
  Select,
  Checkbox,
} from "antd";
import * as d3 from "d3";
import { transitionStyle } from "../../helpers/utility";
import Wrapper from "./index.style";
import { CgArrowsBreakeH } from "react-icons/cg";
import filteredEventsActions from "../../redux/filteredEvents/actions";
import interpretationsActions from "../../redux/interpretations/actions";
import {
  getTierCountsByExactEventKey,
  selectMergedEvents,
} from "../../redux/interpretations/selectors";
import { createExactEventKey } from "../../helpers/interpretationHistory";
import { selectReportEventUids } from "../../redux/filteredEvents/selectors";
import { downloadTsv, eventsToTsv, sortForExport } from "../../helpers/filteredEventsTsv";
import EventInterpretation from "../../helpers/EventInterpretation";
import {
  COLUMN_LAYOUT_STORAGE_KEY,
  mergeColumnOrder,
  readColumnLayout,
  saveColumnLayout,
} from "../../helpers/filteredEventsColumnLayout";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import {
  getVariantReviewStorageKey,
  readVariantReviewStatus,
  saveVariantReviewStatus,
} from "../../helpers/variantReviewStatus";
import ErrorPanel from "../errorPanel";
import FilteredEventDetailsModal from "../filteredEventDetailsModal";
import TierDistributionBarChart from "../tierDistributionBarChart";
import { buildColumnsFromSettings } from "./columnBuilders";
import getDefaultVisibleFilteredEventsColumnKeys, {
  orderFilteredEventsColumns,
} from "./defaultVisibleFilteredEventsColumns";
import { applyColumnPins, moveColumnKey, orderMovableColumns } from "./columnOrder";
import ColumnPinControl from "./columnPinControl";
import ColumnTitle from "./columnTitle";
import { getTableReviewRecords, getEventNavigation, getEventNavigationKey } from "./eventNavigation";
import { captureTableReviewPosition, restoreTableReviewPosition } from "./tableReviewPosition";
import ResizableTitle, {
  ColumnSortControl,
  clampColumnWidth,
  makeColumnsResizable,
} from "./resizableTitle";

const { selectFilteredEvent, setSelectedEventUids, setColumnFilters, resetColumnFilters } = filteredEventsActions;

const EVENT_TYPES = ["all", "snv", "cna", "fusion", "complexsv"];

// Helper function to extract text from column title (handles both strings and JSX)
const getColumnTitle = (title) => {
  if (typeof title === "string") return title;
  if (typeof title === "object" && title?.props?.children) {
    // Handle Text component with children
    const children = Array.isArray(title.props.children)
      ? title.props.children[title.props.children.length - 1]
      : title.props.children;
    return typeof children === "string" ? children : "Column";
  }
  return "Column";
};

export class FilteredEventsListPanel extends Component {
  unmounted = false;
  pendingColumnWidths = {};
  tableContainer = null;
  tableReviewPosition = null;
  tableReviewContext = null;
  restorePositionFrame = null;
  reviewUserId = null;

  getVariantReviewScopeKey = () => getVariantReviewStorageKey({
    userId: this.reviewUserId,
    datasetId: this.props.dataset?.id,
    caseId: this.props.id,
  });

  restoreVariantReviewStatus = (resetCurrent = false) => {
    if (this.unmounted) return;
    const reviewStorageKey = this.getVariantReviewScopeKey();
    this.setState({
      reviewStorageKey,
      reviewStatus: readVariantReviewStatus(reviewStorageKey),
      reviewCacheError: false,
      ...(resetCurrent ? { currentReviewKey: null } : {}),
    }, this.markCurrentEventReviewed);
  };

  handleReviewUserChanged = (user) => {
    if (this.unmounted) return;
    this.reviewUserId = user?.userId ?? null;
    this.restoreVariantReviewStatus();
  };

  handleReviewedChange = (record, reviewed) => {
    const key = getEventNavigationKey(record);
    if (this.unmounted || this.props.loading || this.props.error || this.props.missing ||
      key === null || typeof reviewed !== "boolean" ||
      this.state.reviewStorageKey !== this.getVariantReviewScopeKey()) return;
    const saved = saveVariantReviewStatus(this.state.reviewStorageKey, key, reviewed);
    const cached = saved ? readVariantReviewStatus(this.state.reviewStorageKey) : {};
    this.setState(previous => ({
      reviewStatus: { ...previous.reviewStatus, ...cached, [key]: reviewed },
      reviewCacheError: !saved,
    }));
  };

  markCurrentEventReviewed = () => {
    const { selectedFilteredEvent, loading, error, missing } = this.props;
    const key = getEventNavigationKey(selectedFilteredEvent);
    if (this.unmounted || !this.state.filteredEventDetailsModalPresented ||
      loading || error || missing || key === null ||
      this.state.reviewStorageKey !== this.getVariantReviewScopeKey()) return;
    if (this.state.currentReviewKey !== key) this.setState({ currentReviewKey: key });
    // A stored false is a deliberate clearing, not an invitation to auto-mark again.
    if (!Object.prototype.hasOwnProperty.call(this.state.reviewStatus, key)) {
      this.handleReviewedChange(selectedFilteredEvent, true);
    }
  };

  getEventRowClassName = (record) => {
    const key = getEventNavigationKey(record);
    return [
      "filtered-events-event-row",
      key !== null && this.state.reviewStatus[key] === true && "filtered-events-event-reviewed",
      key !== null && key === this.state.currentReviewKey && "filtered-events-event-current",
    ].filter(Boolean).join(" ");
  };

  getReviewContext = () => JSON.stringify([this.props.id, this.props.dataset?.id]);

  cancelPositionRestore = () => {
    if (this.restorePositionFrame != null && typeof window !== "undefined") {
      window.cancelAnimationFrame?.(this.restorePositionFrame);
    }
    this.restorePositionFrame = null;
  };

  clearReviewPosition = () => {
    this.cancelPositionRestore();
    this.tableReviewPosition = null;
    this.tableReviewContext = null;
  };

  captureReviewPosition = (replace = false) => {
    if (replace || !this.tableReviewPosition) {
      this.cancelPositionRestore();
      this.tableReviewPosition = captureTableReviewPosition(this.tableContainer);
      this.tableReviewContext = this.getReviewContext();
    }
  };

  restoreReviewPosition = () => {
    // Ref callbacks run before componentDidUpdate during a case switch.
    if (this.tableReviewContext !== null && this.tableReviewContext !== this.getReviewContext()) {
      this.clearReviewPosition();
      return;
    }
    const position = this.tableReviewPosition;
    if (this.unmounted || this.props.selectedFilteredEvent || this.props.loading || !position) return;
    if (!restoreTableReviewPosition(this.tableContainer, position)) return;
    this.cancelPositionRestore();
    // AntD measures its scroll container after mounting. Reapply once after that
    // layout pass, without listening to scroll or rerendering the table.
    if (typeof window !== "undefined" && window.requestAnimationFrame) {
      this.restorePositionFrame = window.requestAnimationFrame(() => {
        this.restorePositionFrame = null;
        if (this.unmounted || this.props.selectedFilteredEvent || this.tableReviewPosition !== position) return;
        if (restoreTableReviewPosition(this.tableContainer, position)) {
          this.tableReviewPosition = null;
        }
      });
    } else {
      this.tableReviewPosition = null;
    }
  };

  setTableContainer = (container) => {
    this.tableContainer = container;
    if (container) this.restoreReviewPosition();
  };

  handleSelectFilteredEvent = (record, viewMode) => {
    if (record && !this.props.selectedFilteredEvent) this.captureReviewPosition(true);
    this.props.selectFilteredEvent(record, viewMode);
  };

  handleNavigateEvent = (record, viewMode, records) => {
    const { index } = getEventNavigation(records, record);
    if (index < 0) return;
    const target = records[index];
    this.cancelPositionRestore();
    this.tableReviewContext = this.getReviewContext();
    this.tableReviewPosition = {
      ...(this.tableReviewPosition || captureTableReviewPosition(this.tableContainer) || { top: 0, left: 0, height: 0 }),
      targetKey: getEventNavigationKey(target),
    };
    this.setState({ currentPage: Math.floor(index / this.state.pageSize) + 1 }, () => {
      this.props.selectFilteredEvent(target, viewMode);
    });
  };

  handleResetFilters = () => {
    this.clearReviewPosition();
    this.setState({ currentPage: 1 });
    this.props.resetColumnFilters();
  };

  handleResetColumns = () => {
    this.initializeSelectedColumns();
    this.setState({ columnOrderKeys: [] }, () => {
      this.persistColumnLayout({ columnOrderKeys: [] });
    });
  };

  handleCheckboxChange = (record, checked) => {
    if (record?.uid == null) return;

    const { selectedEventUids, setSelectedEventUids } = this.props;
    if (checked) {
      setSelectedEventUids([
        ...new Set([...selectedEventUids, record.uid]),
      ]);
      return;
    }

    setSelectedEventUids(
      selectedEventUids.filter((uid) => uid !== record.uid)
    );
  };

  getSelectableEventUids = (records) => [
    ...new Set(
      (records || [])
        .filter((record) => record?.uid != null)
        .map((record) => record.uid)
    ),
  ];

  getRecordsMatchingColumnFilters = (records, columns) =>
    getTableReviewRecords(records || [], columns || []);

  handleHeaderCheckboxChange = (records) => {
    const { selectedEventUids, setSelectedEventUids } = this.props;
    const selectableUids = this.getSelectableEventUids(records);
    if (selectableUids.length === 0) return;

    const selectedUids = selectableUids.filter((uid) =>
      selectedEventUids.includes(uid)
    );
    const allSelected =
      selectedUids.length === selectableUids.length &&
      selectableUids.length > 0;

    if (allSelected) {
      setSelectedEventUids(
        selectedEventUids.filter((uid) => !selectableUids.includes(uid))
      );
      return;
    }

    setSelectedEventUids([
      ...new Set([...selectedEventUids, ...selectableUids]),
    ]);
  };

  getHeaderCheckboxState = (records) => {
    const { selectedEventUids } = this.props;
    const selectableUids = this.getSelectableEventUids(records);

    if (selectableUids.length === 0) {
      return { checked: false, indeterminate: false };
    }

    const selectedUids = selectableUids.filter((uid) =>
      selectedEventUids.includes(uid)
    );

    if (selectedUids.length === 0) {
      return { checked: false, indeterminate: false };
    }
    if (selectedUids.length === selectableUids.length) {
      return { checked: true, indeterminate: false };
    }
    return { checked: false, indeterminate: true };
  };

  isEventSelected = (record) => {
    if (record?.uid == null) return false;

    const { selectedEventUids } = this.props;
    return selectedEventUids.includes(record.uid);
  };
  state = {
    eventType: "all",
    selectedColumnKeys: [],
    sortState: {
      columnKey: null,
      order: null,
    },
    columnWidths: {},
    columnOrderKeys: [],
    pinnedColumnKeys: [],
    draggingColumnKey: null,
    pageSize: 50,
    currentPage: 1,
    filteredEventDetailsModalPresented: false,
    reviewStorageKey: null,
    reviewStatus: {},
    reviewCacheError: false,
    currentReviewKey: null,
  };

  getDefaultColumnKeys = (props = this.props) => {
    const { additionalColumns, data: settingsData, dataset } = props;

    // Get columns from settings.json
    const settingsColumns = settingsData?.filteredEventsColumns || [];
    const settingsColumnIds = (
      Array.isArray(settingsColumns) ? settingsColumns : []
    )
      .map((col) => col?.id)
      .filter(Boolean);

    // Get optional columns from current dataset
    // Safely handles cases where optionalFilteredEventsColumns attribute is missing or undefined
    const datasetColumns = dataset?.optionalFilteredEventsColumns || [];
    const datasetColumnIds = (
      Array.isArray(datasetColumns) ? datasetColumns : []
    )
      .map((col) => col?.id)
      .filter(Boolean);

    // Merge: settings columns first, then dataset-specific columns
    const mergedColumnIds = [
      ...new Set([...settingsColumnIds, ...datasetColumnIds]),
    ];
    const additionalColumnIds = (additionalColumns || []).map(
      (column) => column.key,
    );

    return getDefaultVisibleFilteredEventsColumnKeys(
      mergedColumnIds,
      dataset?.defaultVisibleFilteredEventsColumns,
      additionalColumnIds,
    );
  };

  getColumnConfigurationSignature = (props = this.props) => {
    const settingsColumnIds = (props.data?.filteredEventsColumns || [])
      .map((column) => column?.id)
      .filter(Boolean);
    const datasetColumnIds = (props.dataset?.optionalFilteredEventsColumns || [])
      .map((column) => column?.id)
      .filter(Boolean);
    const defaultVisibleColumnIds = Array.isArray(
      props.dataset?.defaultVisibleFilteredEventsColumns,
    )
      ? props.dataset.defaultVisibleFilteredEventsColumns
      : null;
    const additionalColumnIds = (props.additionalColumns || [])
      .map((column) => column?.key)
      .filter(Boolean);

    return JSON.stringify([
      settingsColumnIds,
      datasetColumnIds,
      defaultVisibleColumnIds,
      additionalColumnIds,
    ]);
  };

  handleCloseFilteredEventDetailsModal = async () => {
    this.props.selectFilteredEvent(null);
  };

  handleSegmentedChange = (eventType) => {
    this.clearReviewPosition();
    this.setState({ eventType, currentPage: 1, draggingColumnKey: null });
  };

  handleColumnSelectionChange = (selectedKeys) => {
    this.setState({ selectedColumnKeys: selectedKeys, draggingColumnKey: null });
  };

  handleTierChange = async (record, tier) => {
    const { id, dataset, updateInterpretation } = this.props;
    const { ensureUser } = await import("../../helpers/userAuth");

    try {
      await ensureUser();
    } catch (error) {
      return;
    }

    const interpretation = new EventInterpretation({
      datasetId: dataset?.id,
      caseId: id || record?.id || "UNKNOWN",
      alterationId: record?.uid || "UNKNOWN",
      gene: record?.gene,
      variant: record?.variant,
      variant_type: record?.type,
      data: { tier: String(tier) },
    });

    updateInterpretation(interpretation.toJSON());
  };

  restoreColumnLayout = () => {
    if (this.unmounted) return;
    this.pendingColumnWidths = {};
    this.setState({
      ...readColumnLayout(),
      draggingColumnKey: null,
    });
  };

  handleColumnLayoutStorage = (event) => {
    if (event.key === null || event.key === COLUMN_LAYOUT_STORAGE_KEY || /^gos\.u\..*\.filteredEventsColumnLayout\.v1$/.test(event.key || "")) {
      this.restoreColumnLayout();
    }
    if (event.key === null || event.key === "gOS_user") {
      this.handleReviewUserChanged({ userId: getCurrentUserId() });
    } else if (event.key === this.state.reviewStorageKey) {
      this.restoreVariantReviewStatus();
    }
  };

  persistColumnLayout = (patch) => {
    if (this.unmounted) return;
    // Caller-owned modal columns can reuse keys with unrelated meanings.
    // Only configured data-column widths are portable between tables/cases.
    const configuredKeys = new Set([
      ...(this.props.data?.filteredEventsColumns || []),
      ...(this.props.dataset?.optionalFilteredEventsColumns || []),
    ].map((column) => column.id));
    const columnWidths = Object.fromEntries(
      Object.entries(patch.columnWidths || {}).filter(([key]) => configuredKeys.has(key)),
    );
    saveColumnLayout({ ...patch, columnWidths });
  };

  componentDidMount() {
    this.unmounted = false;
    this.initializeSelectedColumns();
    this.restoreColumnLayout();
    this.reviewUserId = getCurrentUserId();
    this.restoreVariantReviewStatus();
    userAuthRepository.emitter.on("userChanged", this.handleReviewUserChanged);
    if (typeof window !== "undefined") {
      window.addEventListener("storage", this.handleColumnLayoutStorage);
    }
  }

  componentDidUpdate(prevProps) {
    const contextChanged = prevProps.id !== this.props.id ||
      prevProps.dataset?.id !== this.props.dataset?.id;
    const filtersChanged = JSON.stringify(prevProps.columnFilters || {}) !==
      JSON.stringify(this.props.columnFilters || {});
    if (contextChanged || filtersChanged) {
      this.clearReviewPosition();
      this.setState({ currentPage: 1 });
    }
    if (contextChanged) this.restoreVariantReviewStatus(true);
    if (!contextChanged && !prevProps.selectedFilteredEvent && this.props.selectedFilteredEvent) {
      this.captureReviewPosition();
    }
    if (
      this.getColumnConfigurationSignature(prevProps) !==
      this.getColumnConfigurationSignature(this.props)
    ) {
      this.initializeSelectedColumns();
    }

    const hasEventSelection = Boolean(this.props.selectedFilteredEvent);
    if (this.state.draggingColumnKey != null && (
      this.props.loading || !this.props.inViewport ||
      this.props.error || this.props.missing ||
      (hasEventSelection && this.state.filteredEventDetailsModalPresented) ||
      prevProps.selectedFilteredEvent !== this.props.selectedFilteredEvent ||
      !this.state.selectedColumnKeys.includes(this.state.draggingColumnKey)
    )) {
      this.handleColumnDragEnd();
    }
    if (
      !hasEventSelection &&
      this.state.filteredEventDetailsModalPresented
    ) {
      this.setState({ filteredEventDetailsModalPresented: false });
    }
    if (!contextChanged) {
      this.restoreReviewPosition();
      this.markCurrentEventReviewed();
    }
  }

  componentWillUnmount() {
    // Child header cleanup may run after the panel's own unmount callback.
    this.unmounted = true;
    this.clearReviewPosition();
    this.pendingColumnWidths = {};
    userAuthRepository.emitter.off("userChanged", this.handleReviewUserChanged);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this.handleColumnLayoutStorage);
    }
  }

  handleFilteredEventDetailsModalOpenChange = (presented) => {
    if (presented) this.captureReviewPosition();
    if (presented !== this.state.filteredEventDetailsModalPresented) {
      this.setState({
        filteredEventDetailsModalPresented: presented,
        draggingColumnKey: null,
      }, this.markCurrentEventReviewed);
    } else if (presented) {
      this.markCurrentEventReviewed();
    }
  };

  initializeSelectedColumns = () => {
    this.setState({
      selectedColumnKeys: this.getDefaultColumnKeys(),
      draggingColumnKey: null,
    });
  };

  handleColumnPinToggle = (columnKey) => {
    if (this.unmounted) return;
    const configured = [
      ...(this.props.data?.filteredEventsColumns || []),
      ...(this.props.dataset?.optionalFilteredEventsColumns || []),
    ].some((column) => column.id === columnKey);
    if (!configured) return;

    this.setState(({ pinnedColumnKeys }) => ({
      pinnedColumnKeys: pinnedColumnKeys.includes(columnKey)
        ? pinnedColumnKeys.filter((key) => key !== columnKey)
        : [...pinnedColumnKeys, columnKey],
      draggingColumnKey: null,
    }), () => this.persistColumnLayout({ pinnedColumnKeys: this.state.pinnedColumnKeys }));
  };

  handleColumnDragStart = (columnKey) => {
    this.setState({ draggingColumnKey: columnKey });
  };

  handleColumnDragEnd = () => {
    if (!this.unmounted) this.setState({ draggingColumnKey: null });
  };

  handleColumnDrop = (targetKey, movableColumnKeys) => {
    if (this.unmounted) return;
    const reordered = moveColumnKey(movableColumnKeys, this.state.draggingColumnKey, targetKey);
    if (reordered === movableColumnKeys) {
      this.handleColumnDragEnd();
      return;
    }
    this.setState(({ columnOrderKeys }) => ({
      columnOrderKeys: mergeColumnOrder(columnOrderKeys, reordered),
      draggingColumnKey: null,
    }), () => this.persistColumnLayout({ columnOrderKeys: reordered }));
  };

  handleColumnResize = (columnKey) => (_, { size } = {}) => {
    if (this.unmounted || !Number.isFinite(size?.width)) return;
    this.pendingColumnWidths[columnKey] = clampColumnWidth(size.width);
  };

  handleColumnResizeStop = (columnKey) => (event, data) => {
    if (this.unmounted) return;
    this.handleColumnResize(columnKey)(event, data);
    const widths = this.pendingColumnWidths;
    this.pendingColumnWidths = {};
    if (Object.keys(widths).length === 0) return;

    this.setState(({ columnWidths }) =>
      Object.keys(widths).some((key) => widths[key] !== columnWidths[key])
        ? { columnWidths: { ...columnWidths, ...widths } }
        : null,
      () => this.persistColumnLayout({ columnWidths: widths }),
    );
  };

  // the rows as filtered (event type, page filter, column filters) and sorted in the table
  handleExportTsv = (records, columns) => {
    const rows = sortForExport(records, columns, this.state.sortState);
    const name = `${this.props.id || "case"}_filtered_events${this.state.eventType === "all" ? "" : `_${this.state.eventType}`}.tsv`;
    downloadTsv(eventsToTsv(rows, columns.filter((column) => typeof column.exportValue === "function")), name);
  };

  handleTableChange = (pagination, filters, sorter) => {
    const columnFilters = {};
    Object.keys(filters).forEach((key) => {
      if (filters[key] && filters[key].length > 0) {
        columnFilters[key] = filters[key];
      }
    });

    const sortState = {
      columnKey: sorter?.columnKey || null,
      order: sorter?.order || null,
    };

    this.props.setColumnFilters(columnFilters);
    this.setState({
      sortState,
      pageSize: pagination?.pageSize || this.state.pageSize,
      currentPage: pagination?.current || this.state.currentPage,
      draggingColumnKey: null,
    });
  };

  getTierTooltipContent = (record) => {
    const { interpretationsStatus, tierCountsByEvent = {} } = this.props;
    if (interpretationsStatus === "pending") {
      return "Loading tier distribution...";
    }

    const eventKey = createExactEventKey(record);
    const tierCounts = tierCountsByEvent[eventKey] || { 1: 0, 2: 0, 3: 0 };
    const total =
      (tierCounts[1] || 0) + (tierCounts[2] || 0) + (tierCounts[3] || 0);
    if (total === 0) {
      return "No retiering found for this gene variant";
    }
    const originalRecord = this.props.originalFilteredEvents.find(
      (r) => r.uid === record.uid
    );
    const originalTier = originalRecord?.tier || 3;
    return (
      <TierDistributionBarChart
        width={300}
        height={150}
        tierCounts={tierCounts}
        originalTier={originalTier}
        gene={record.gene}
        variantType={record.type}
        variant={record.variant}
      />
    );
  };

  render() {
    const {
      t,
      id,
      filteredEvents,
      selectedFilteredEvent,
      viewMode,
      loading,
      error,
      missing,
      genome,
      mutations,
      chromoBins,
      genomeCoverage,
      methylationBetaCoverage,
      methylationIntensityCoverage,
      hetsnps,
      genes,
      allelic,
      igv,
      additionalColumns,
      data,
      dataset,
      inViewport,
    } = this.props;

    if (missing) return null;

    const filteredEventDetailsSelected = Boolean(selectedFilteredEvent);

    let {
      eventType,
      selectedColumnKeys,
      sortState,
      columnWidths,
      columnOrderKeys,
      pinnedColumnKeys,
      draggingColumnKey,
      pageSize,
      currentPage,
      filteredEventDetailsModalPresented,
    } = this.state;

    // optional pre-filter whose result also drives the category counts (single-cell: upstream-only fusions)
    const countedEvents = this.props.countFilter ? filteredEvents.filter(this.props.countFilter) : filteredEvents;
    let recordsHash = d3.group(countedEvents, (d) => d.eventType);
    let records =
      (eventType === "all" ? countedEvents : recordsHash.get(eventType)) || [];
    // optional row filter from the page (e.g. single-cell "strong events only")
    if (this.props.recordFilter) records = records.filter(this.props.recordFilter);

    const { columnFilters } = this.props;
    const filterValues = { ...columnFilters };

    // Build columns from settings.json and dataset configuration
    const columns = buildColumnsFromSettings(
      data?.filteredEventsColumns || [],
      dataset?.optionalFilteredEventsColumns || [],
      records,
      {
        t,
        selectFilteredEvent: this.handleSelectFilteredEvent,
        getTierTooltipContent: this.getTierTooltipContent,
        onTierChange: this.handleTierChange,
      },
      filterValues
    );

    const orderedColumns = orderMovableColumns(
      orderFilteredEventsColumns(
        columns,
        dataset?.defaultVisibleFilteredEventsColumns,
      ),
      columnOrderKeys,
    );
    const movableColumnKeys = orderedColumns
      .filter((column) => !column.fixed && !pinnedColumnKeys.includes(column.key))
      .map((column) => column.key);
    const withHeaderControls = (column, movable = false) => ({
      ...column,
      title: typeof column.title === "function"
        ? (titleProps) => <ColumnTitle title={column.title(titleProps)} />
        : <ColumnTitle title={column.title} />,
      ...(column.sorter
        ? {
            showSorterTooltip: false,
            sortIcon: ({ sortOrder }) => (
              <ColumnSortControl
                sortOrder={sortOrder}
                title={getColumnTitle(column.title)}
              />
            ),
          }
        : {}),
      onHeaderCell: (currentColumn) => ({
        ...column.onHeaderCell?.(currentColumn),
        headerLabel: getColumnTitle(column.title),
        sortControlOnly: Boolean(column.sorter),
        ...(movable
          ? {
              columnKey: column.key,
              draggingColumnKey,
              onColumnDragStart: this.handleColumnDragStart,
              onColumnDrop: (key) => this.handleColumnDrop(key, movableColumnKeys),
              onColumnDragEnd: this.handleColumnDragEnd,
            }
          : {}),
      }),
    });
    const columnsWithSortState = orderedColumns.map((column) => {
      const pinned = pinnedColumnKeys.includes(column.key);
      const col = withHeaderControls(column, !column.fixed && !pinned);
      if (!column.fixed) {
        const title = getColumnTitle(column.title);
        col.title = (
          <span className="filtered-events-column-title">
            {col.title}
            <ColumnPinControl
              columnKey={column.key}
              pinned={pinned}
              label={t(`components.filtered-events-panel.${pinned ? "unpin-column" : "pin-column"}`, { title })}
              onToggle={this.handleColumnPinToggle}
            />
          </span>
        );
        // Reserve the hidden button's space so hover never shifts the title.
        col.width = (Number(column.width) || 120) + 28;
      }
      if (!col.sorter) return col;
      return {
        ...col,
        sortOrder: sortState.columnKey === col.key ? sortState.order : null,
      };
    });

    const selectedDataColumns = applyColumnPins([
      ...(additionalColumns || []).map((column) => withHeaderControls(column)),
      ...columnsWithSortState,
    ].filter((column) => selectedColumnKeys.includes(column.key)), pinnedColumnKeys);
    const filteredRecords = this.getRecordsMatchingColumnFilters(
      records,
      selectedDataColumns
    );
    const navigation = getEventNavigation(filteredRecords, selectedFilteredEvent);
    const tablePage = Math.min(currentPage, Math.max(1, Math.ceil(filteredRecords.length / pageSize)));
    const tableReleased = filteredEventDetailsSelected && filteredEventDetailsModalPresented;
    const headerCheckboxState = this.getHeaderCheckboxState(filteredRecords);
    const checkboxColumn = {
      title: (
        <Checkbox
          checked={headerCheckboxState.checked}
          disabled={this.getSelectableEventUids(filteredRecords).length === 0}
          indeterminate={headerCheckboxState.indeterminate}
          onChange={() => this.handleHeaderCheckboxChange(filteredRecords)}
        >
          {t("components.filtered-events-panel.add-to-report")}
        </Checkbox>
      ),
      key: "select",
      width: 150,
      fixed: "left",
      align: "center",
      render: (_, record) => (
        <Checkbox
          checked={this.isEventSelected(record)}
          disabled={record?.uid == null}
          onChange={(event) =>
            this.handleCheckboxChange(record, event.target.checked)
          }
        />
      ),
    };
    const resizableColumns = makeColumnsResizable(
      selectedDataColumns,
      columnWidths,
      this.handleColumnResize,
      this.handleColumnResizeStop
    );
    const visibleColumns = [checkboxColumn, ...resizableColumns];
    const tableScrollWidth = visibleColumns.reduce(
      (total, column) => total + (Number(column.width) || 0),
      0
    );

    return (
      <Wrapper>
        {error ? (
          <Row className="ant-panel-container ant-home-plot-container">
            <Col className="gutter-row table-container" span={24}>
              <ErrorPanel
                avatar={<CgArrowsBreakeH />}
                header={t("components.filtered-events-panel.header")}
                title={t("components.filtered-events-panel.error.title", {
                  id,
                })}
                subtitle={t("components.filtered-events-panel.error.subtitle")}
                explanationTitle={t(
                  "components.filtered-events-panel.error.explanation.title"
                )}
                explanationDescription={error.stack}
              />
            </Col>
          </Row>
        ) : (
          <div>
            <Row
              className="ant-panel-container ant-home-plot-container"
              align="middle"
              justify="space-between"
              style={transitionStyle(inViewport)}
            >
              {inViewport && (
                <Col flex="auto">
                  <Segmented
                    size="small"
                    options={EVENT_TYPES.map((d) => {
                      return {
                        label: (
                          <span
                            dangerouslySetInnerHTML={{
                              __html: t(
                                "components.filtered-events-panel.event",
                                {
                                  eventType: t(
                                    `components.filtered-events-panel.event-types.${d}`
                                  ),
                                  count: (d === "all"
                                    ? countedEvents
                                    : recordsHash.get(d) || []
                                  ).length,
                                }
                              ),
                            }}
                          />
                        ),
                        value: d,
                        disabled:
                          (d === "all"
                            ? countedEvents
                            : recordsHash.get(d) || []
                          ).length === 0,
                      };
                    })}
                    onChange={(d) => this.handleSegmentedChange(d)}
                    value={eventType}
                  />
                </Col>
              )}
              {inViewport && (
                <Col style={{ textAlign: "right" }} flex="none">
                  <Button
                    type="link"
                    className="export-tsv-btn"
                    disabled={filteredRecords.length === 0}
                    onClick={() => this.handleExportTsv(filteredRecords, selectedDataColumns)}
                  >
                    {t("components.filtered-events-panel.export-tsv", { count: filteredRecords.length })}
                  </Button>
                  <Button
                    type="link"
                    onClick={this.handleResetFilters}
                    className="reset-filters-btn"
                  >
                    {t("components.filtered-events-panel.reset-filters")}
                  </Button>
                </Col>
              )}
            </Row>
            <Row
              className="ant-panel-container ant-home-plot-container"
              align="middle"
              justify="space-between"
              style={{ marginBottom: "12px", ...transitionStyle(inViewport) }}
            >
              {inViewport && (
                <Col flex="auto" className="filtered-events-column-controls">
                  <Select
                    mode="multiple"
                    placeholder={t(
                      "components.filtered-events-panel.select-columns"
                    )}
                    value={selectedColumnKeys}
                    onChange={this.handleColumnSelectionChange}
                    style={{ width: "50%" }}
                    size="small"
                    maxTagCount="responsive"
                  >
                    {orderedColumns.map((col) => (
                      <Select.Option key={col.key} value={col.key}>
                        {getColumnTitle(col.title)}
                      </Select.Option>
                    ))}
                    {(additionalColumns || []).map((col) => (
                      <Select.Option key={col.key} value={col.key}>
                        {getColumnTitle(col.title)}
                      </Select.Option>
                    ))}
                  </Select>
                  <Button
                    type="link"
                    onClick={this.handleResetColumns}
                    className="reset-columns-btn"
                  >
                    {t("components.filtered-events-panel.reset-columns")}
                  </Button>
                </Col>
              )}
            </Row>
            {/* Release heavy rows, but reserve their space to avoid moving the outer page. */}
              <Row
                className="ant-panel-container ant-home-plot-container"
                style={{ ...transitionStyle(inViewport), minHeight: tableReleased ? this.tableReviewPosition?.height : undefined }}
              >
                {inViewport && !tableReleased && (
                  <Col ref={this.setTableContainer} className="gutter-row table-container" span={24}>
                    <Skeleton active loading={loading}>
                      <Table
                        components={{ header: { cell: ResizableTitle } }}
                        columns={visibleColumns}
                        dataSource={records}
                        rowClassName={this.getEventRowClassName}
                        rowKey={getEventNavigationKey}
                        onRow={(record) => ({ "data-review-key": getEventNavigationKey(record) })}
                        pagination={{ current: tablePage, pageSize }}
                        showSorterTooltip={false}
                        onChange={this.handleTableChange}
                        scroll={{ x: tableScrollWidth || "100%", y: 500 }}
                        tableLayout="fixed"
                      />
                    </Skeleton>
                  </Col>
                )}
              </Row>
            {filteredEventDetailsSelected &&
              createPortal(
                <FilteredEventDetailsModal
                  open
                  onClose={this.handleCloseFilteredEventDetailsModal}
                  afterOpenChange={
                    this.handleFilteredEventDetailsModalOpenChange
                  }
                  initialTab={viewMode}
                  navigation={navigation}
                  onNavigate={(record, tab) => this.handleNavigateEvent(record, tab, filteredRecords)}
                  genome={genome}
                  mutations={mutations}
                  genomeCoverage={genomeCoverage}
                  methylationBetaCoverage={methylationBetaCoverage}
                  methylationIntensityCoverage={
                    methylationIntensityCoverage
                  }
                  hetsnps={hetsnps}
                  genes={genes}
                  igv={igv}
                  chromoBins={chromoBins}
                  allelic={allelic}
                  record={selectedFilteredEvent}
                  actionsDisabled={loading || Boolean(error) || missing}
                  reportSelected={this.isEventSelected(selectedFilteredEvent)}
                  onReportChange={checked => this.handleCheckboxChange(this.props.selectedFilteredEvent, checked)}
                  reviewed={this.state.reviewStatus[getEventNavigationKey(selectedFilteredEvent)] === true}
                  reviewDisabled={getEventNavigationKey(selectedFilteredEvent) === null}
                  onReviewedChange={checked => this.handleReviewedChange(this.props.selectedFilteredEvent, checked)}
                  reviewCacheError={this.state.reviewCacheError}
                />,
                document.body,
              )}
          </div>
        )}
      </Wrapper>
    );
  }
}
FilteredEventsListPanel.propTypes = {};
FilteredEventsListPanel.defaultProps = {};
const mapDispatchToProps = (dispatch) => ({
  selectFilteredEvent: (filteredEvent, viewMode) =>
    dispatch(selectFilteredEvent(filteredEvent, viewMode)),
  setSelectedEventUids: (uids) =>
    dispatch(setSelectedEventUids(uids)),
  setColumnFilters: (columnFilters) =>
    dispatch(setColumnFilters(columnFilters)),
  resetColumnFilters: () =>
    dispatch(resetColumnFilters()),
  updateInterpretation: (interpretation) =>
    dispatch(interpretationsActions.updateInterpretation(interpretation)),
});
const mapStateToProps = (state) => {
  const mergedEvents = selectMergedEvents(state);
  const tierCountsByEvent = getTierCountsByExactEventKey(state);

  return {
    loading: state.FilteredEvents.loading,
    filteredEvents: mergedEvents.filteredEvents,
    originalFilteredEvents: state.FilteredEvents.originalFilteredEvents,
    selectedFilteredEvent: mergedEvents.selectedFilteredEvent,
    selectedEventUids: selectReportEventUids(state),
    columnFilters: state.FilteredEvents.columnFilters || {},
    viewMode: state.FilteredEvents.viewMode,
    error: state.FilteredEvents.error,
    missing: state.FilteredEvents.missing,
    id: state.CaseReport.id,
    report: state.CaseReport.metadata,
    genome: state.Genome,
    mutations: state.Mutations,
    allelic: state.Allelic,
    chromoBins: state.Settings.chromoBins,
    genomeCoverage: state.GenomeCoverage,
    methylationBetaCoverage: state.MethylationBetaCoverage,
    methylationIntensityCoverage: state.MethylationIntensityCoverage,
    hetsnps: state.Hetsnps,
    genes: state.Genes,
    igv: state.Igv,
    CaseReport: state.CaseReport,
    interpretationsStatus: state.Interpretations?.status,
    tierCountsByEvent,
    dataset: state?.Settings?.dataset,
    data: state?.Settings?.data,
  };
};
export default connect(
  mapStateToProps,
  mapDispatchToProps
)(
  withRouter(
    withTranslation("common")(
      handleViewport(FilteredEventsListPanel, { rootMargin: "-1.0px" })
    )
  )
);
