/** @jest-environment node */
/* eslint-disable import/first */

jest.mock("react-dom", () => ({ createPortal: jest.fn() }));
jest.mock("react-i18next", () => ({
  withTranslation: () => (Component) => Component,
}));
jest.mock("react-router-dom", () => ({
  withRouter: (Component) => Component,
}));
jest.mock("react-in-viewport", () => (Component) => Component);
jest.mock("react-redux", () => ({
  connect: () => (Component) => Component,
}));
jest.mock("antd", () => {
  const Select = () => null;
  Select.Option = "SelectOption";

  return {
    Table: "Table",
    Button: "Button",
    Row: "Row",
    Col: "Col",
    Segmented: "Segmented",
    Skeleton: "Skeleton",
    Select,
    Checkbox: "Checkbox",
    Slider: "Slider",
  };
});
jest.mock("d3", () => ({
  group: (records, getKey) =>
    records.reduce((groups, record) => {
      const key = getKey(record);
      groups.set(key, [...(groups.get(key) || []), record]);
      return groups;
    }, new Map()),
}));
jest.mock("react-icons/cg", () => ({ CgArrowsBreakeH: "Icon" }));
jest.mock("../../helpers/utility", () => ({
  transitionStyle: () => ({}),
}));
jest.mock("../../redux/filteredEvents/actions", () => ({
  __esModule: true,
  default: {
    selectFilteredEvent: jest.fn(),
    setSelectedEventUids: jest.fn(),
    setColumnFilters: jest.fn(),
    resetColumnFilters: jest.fn(),
  },
}));
jest.mock("../../redux/interpretations/actions", () => ({
  __esModule: true,
  default: { updateInterpretation: jest.fn() },
}));
jest.mock("../../redux/interpretations/selectors", () => ({
  selectMergedEvents: jest.fn(),
}));
jest.mock("../../helpers/EventInterpretation", () => jest.fn());
jest.mock("../../helpers/userAuth", () => {
  const EventEmitter = require("eventemitter3");
  return {
    getCurrentUserId: jest.fn(() => null),
    userAuthRepository: { emitter: new EventEmitter() },
  };
});
jest.mock("./index.style", () => "Wrapper");
jest.mock("../errorPanel", () => "ErrorPanel");
jest.mock(
  "../filteredEventDetailsModal",
  () => "FilteredEventDetailsModal",
);
jest.mock("../tierDistributionBarChart", () => "TierDistributionBarChart");
jest.mock("./columnBuilders", () => ({ buildColumnsFromSettings: jest.fn() }));

import React from "react";
import { createPortal } from "react-dom";
import { buildColumnsFromSettings } from "./columnBuilders";
import { FilteredEventsListPanel } from "./index";
import ResizableTitle, { ColumnSortControl, MIN_COLUMN_WIDTH } from "./resizableTitle";
import ColumnPinControl from "./columnPinControl";
import ColumnTitle from "./columnTitle";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import { COLUMN_LAYOUT_STORAGE_KEY, readColumnLayout, saveColumnLayout } from "../../helpers/filteredEventsColumnLayout";
import { getVariantReviewStorageKey, readVariantReviewStatus, saveVariantReviewStatus } from "../../helpers/variantReviewStatus";
import { getEventNavigationKey } from "./eventNavigation";

function findElementByType(node, type, predicate = () => true) {
  if (!React.isValidElement(node)) return null;
  if (node.type === type && predicate(node)) return node;
  if (node.type === "Skeleton" && node.props.loading) return null;

  for (const child of React.Children.toArray(node.props.children)) {
    const match = findElementByType(child, type, predicate);
    if (match) return match;
  }
  return null;
}

describe("FilteredEventsListPanel saved browser layout", () => {
  let previousWindow;
  let storage;
  let listeners;
  let panels;

  const signInWithSaving = (on = true) => {
    storage.setItem("gOS_user", JSON.stringify({ userId: "u1", displayName: "t" }));
    if (on) storage.setItem("gos.u.u1.viewSettings.on", "1");
    else storage.removeItem("gos.u.u1.viewSettings.on");
    storage.setItem.mockClear();
  };

  beforeEach(() => {
    previousWindow = global.window;
    const items = new Map();
    storage = {
      getItem: jest.fn((key) => items.get(key) ?? null),
      setItem: jest.fn((key, value) => items.set(key, value)),
      removeItem: jest.fn((key) => items.delete(key)),
    };
    // opt-in design: the column layout persists only for a signed-in user with "Remember my view settings" on
    signInWithSaving();
    listeners = new Map();
    panels = [];
    global.window = {
      localStorage: storage,
      addEventListener: jest.fn((name, callback) => listeners.set(callback, name)),
      removeEventListener: jest.fn((name, callback) => listeners.delete(callback)),
    };
    getCurrentUserId.mockReset().mockReturnValue(null);
  });

  afterEach(() => {
    panels.forEach((panel) => panel.componentWillUnmount());
    userAuthRepository.emitter.removeAllListeners();
    getCurrentUserId.mockReturnValue(null);
    global.window = previousWindow;
  });

  function makePanel(id = "case-1", dataset = {}) {
    const panel = new FilteredEventsListPanel({
      id, dataset, inViewport: true,
      data: { filteredEventsColumns: ["gene", "tier"].map((key) => ({ id: key })) },
      additionalColumns: [{ key: "caller" }],
      resetColumnFilters: jest.fn(),
    });
    panel.setState = (update, callback) => {
      panel.state = { ...panel.state, ...(typeof update === "function" ? update(panel.state) : update) };
      callback?.();
    };
    panel.componentDidMount();
    panels.push(panel);
    return panel;
  }

  function reorder(panel, from = "gene", to = "tier", keys = ["gene", "tier"]) {
    panel.handleColumnDragStart(from);
    panel.handleColumnDrop(to, keys);
  }

  it("does not persist the column layout when signed out or with the switch off", () => {
    storage.removeItem("gOS_user");
    let panel = makePanel();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 340 } });
    expect(storage.setItem).not.toHaveBeenCalled();
    signInWithSaving(false);
    panel = makePanel();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 340 } });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(readColumnLayout().columnWidths).toEqual({});
  });

  it("saves (signed in, switch on) on resize completion/drop and restores across cases, reloads and datasets", () => {
    const panel = makePanel();
    panel.handleColumnResize("gene")(null, { size: { width: 310 } });
    expect(storage.setItem).not.toHaveBeenCalled();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 340 } });
    reorder(panel);
    const restored = makePanel("case-2", { id: "other-dataset", defaultVisibleFilteredEventsColumns: ["gene"] });
    expect(restored.state).toMatchObject({ columnWidths: { gene: 340 }, columnOrderKeys: ["tier", "gene"], selectedColumnKeys: ["gene", "caller"], pageSize: 50 });
    expect(Object.keys(JSON.parse(storage.getItem(`gos.u.u1.${COLUMN_LAYOUT_STORAGE_KEY.replace(/^gos\./, "")}`)))).toEqual(["columnWidths", "columnOrderKeys", "pinnedColumnKeys"]);
    const previousProps = restored.props;
    restored.props = { ...restored.props, dataset: { defaultVisibleFilteredEventsColumns: ["tier"] } };
    restored.componentDidUpdate(previousProps);
    expect(restored.state.columnOrderKeys).toEqual(["tier", "gene"]);
  });

  it("clears filters without changing hidden columns, saved order, widths or pins", () => {
    saveColumnLayout({
      columnWidths: { gene: 340, extra: 450 },
      columnOrderKeys: ["gene", "extra", "tier"],
      pinnedColumnKeys: ["extra"],
    });
    const panel = makePanel();
    reorder(panel);
    panel.handleColumnSelectionChange(["gene", "caller"]);
    const previousState = { ...panel.state };
    const previousLayout = readColumnLayout();
    storage.setItem.mockClear();

    panel.handleResetFilters();

    expect(panel.props.resetColumnFilters).toHaveBeenCalledTimes(1);
    expect(panel.state).toEqual(previousState);
    expect(readColumnLayout()).toEqual(previousLayout);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(makePanel("case-2").state.columnOrderKeys).toEqual(["tier", "extra", "gene"]);
  });

  it("resets column defaults and saved order independently while retaining widths and pins", () => {
    saveColumnLayout({
      columnWidths: { gene: 340, extra: 450 },
      columnOrderKeys: ["gene", "extra", "tier"],
      pinnedColumnKeys: ["gene", "extra"],
    });
    const dataset = { defaultVisibleFilteredEventsColumns: ["tier", "gene"] };
    const panel = makePanel("case-1", dataset);
    panel.handleColumnSelectionChange(["gene"]);
    panel.handleColumnDragStart("tier");
    panel.state.pageSize = 10;
    panel.state.sortState = { columnKey: "gene", order: "descend" };
    panel.state.eventType = "snv";
    panel.props.columnFilters = { tier: [1] };

    panel.handleResetColumns();

    expect(panel.state).toMatchObject({
      selectedColumnKeys: ["tier", "gene", "caller"],
      columnOrderKeys: [], draggingColumnKey: null,
      columnWidths: { gene: 340, extra: 450 }, pinnedColumnKeys: ["gene", "extra"],
      pageSize: 10, sortState: { columnKey: "gene", order: "descend" }, eventType: "snv",
    });
    expect(panel.props.resetColumnFilters).not.toHaveBeenCalled();
    expect(panel.props.columnFilters).toEqual({ tier: [1] });
    expect(readColumnLayout()).toEqual({
      columnWidths: { gene: 340, extra: 450 }, columnOrderKeys: [], pinnedColumnKeys: ["gene", "extra"],
    });
    expect(makePanel("case-2", dataset).state).toMatchObject({
      selectedColumnKeys: ["tier", "gene", "caller"], columnOrderKeys: [],
      columnWidths: { gene: 340, extra: 450 }, pinnedColumnKeys: ["gene", "extra"],
    });
  });

  it("restores pins across cases, preserves absent/hidden pins and retains them on filter reset", () => {
    saveColumnLayout({ pinnedColumnKeys: ["dataset-only"] });
    const panel = makePanel();
    panel.handleColumnPinToggle("gene");
    panel.handleColumnPinToggle("caller");
    panel.handleColumnPinToggle("unknown");
    expect(readColumnLayout().pinnedColumnKeys).toEqual(["dataset-only", "gene"]);
    const restored = makePanel("case-2", { defaultVisibleFilteredEventsColumns: ["tier"] });
    expect(restored.state.pinnedColumnKeys).toEqual(["dataset-only", "gene"]);
    panel.handleResetFilters();
    expect(readColumnLayout().pinnedColumnKeys).toEqual(["dataset-only", "gene"]);
    panel.handleColumnPinToggle("gene");
    expect(readColumnLayout().pinnedColumnKeys).toEqual(["dataset-only"]);
    for (const callback of listeners.keys()) callback({ key: COLUMN_LAYOUT_STORAGE_KEY });
    expect(restored.state.pinnedColumnKeys).toEqual(["dataset-only"]);
    panel.componentWillUnmount();
    panel.handleColumnPinToggle("tier");
    expect(readColumnLayout().pinnedColumnKeys).toEqual(["dataset-only"]);
  });

  it("does not share caller-owned column widths", () => {
    const panel = makePanel();
    panel.handleColumnResizeStop("caller")(null, { size: { width: 400 } });
    expect(panel.state.columnWidths.caller).toBe(400);
    expect(readColumnLayout().columnWidths).toEqual({});
  });

  it("shares one layout across sign-in, user changes and sign-out independently of review identity", () => {
    const panel = makePanel();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 440 } });
    reorder(panel);
    for (const userId of ["user-a", "user-b", null]) {
      getCurrentUserId.mockReturnValue(userId);
      userAuthRepository.emitter.emit("userChanged", userId ? { userId } : null);
      for (const callback of listeners.keys()) callback({ key: "gOS_user" });
      const restored = makePanel();
      expect(restored.state).toMatchObject({ columnWidths: { gene: 440 }, columnOrderKeys: ["tier", "gene"] });
      expect(panel.state).toMatchObject({ columnWidths: { gene: 440 }, columnOrderKeys: ["tier", "gene"] });
    }
    panel.handleColumnResizeStop("gene")(null, { size: { width: 500 } });
    expect(readColumnLayout().columnWidths.gene).toBe(500);
    expect(getCurrentUserId).toHaveBeenCalled();
    expect(userAuthRepository.emitter.listenerCount("userChanged")).toBe(panels.length);
  });

  it("refreshes only layout/clear storage events and releases subscriptions on unmount", () => {
    const panel = makePanel();
    expect(listeners.size).toBe(1);
    saveColumnLayout({ columnWidths: { gene: 350 } });
    for (const callback of listeners.keys()) callback({ key: "gOS_user" });
    expect(panel.state.columnWidths).toEqual({});
    for (const callback of listeners.keys()) callback({ key: COLUMN_LAYOUT_STORAGE_KEY });
    expect(panel.state.columnWidths.gene).toBe(350);
    storage.getItem.mockReturnValue(null);
    for (const callback of listeners.keys()) callback({ key: null });
    expect(panel.state.columnWidths).toEqual({});
    panel.componentWillUnmount();
    expect(listeners.size).toBe(0);
  });

  it("keeps interactions functional if storage is unavailable", () => {
    storage.getItem.mockImplementation(() => { throw new Error("denied"); });
    storage.setItem.mockImplementation(() => { throw new Error("full"); });
    const panel = makePanel();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 350 } });
    reorder(panel);
    panel.handleColumnPinToggle("gene");
    expect(panel.state).toMatchObject({ columnWidths: { gene: 350 }, columnOrderKeys: ["tier", "gene"], pinnedColumnKeys: ["gene"] });
    panel.handleColumnSelectionChange(["tier"]);
    panel.handleResetColumns();
    expect(panel.state).toMatchObject({
      columnWidths: { gene: 350 }, columnOrderKeys: [], pinnedColumnKeys: ["gene"],
      selectedColumnKeys: ["gene", "tier", "caller"],
    });
    expect(panel.props.resetColumnFilters).not.toHaveBeenCalled();
  });
});

describe("FilteredEventsListPanel default visible columns", () => {
  it("applies dataset defaults on mount and Reset Columns, not Reset Filters", () => {
    const resetColumnFilters = jest.fn();
    const panel = new FilteredEventsListPanel({
      additionalColumns: [{ key: "caller-column" }],
      data: {
        filteredEventsColumns: [{ id: "gene" }, { id: "tier" }],
      },
      dataset: {
        optionalFilteredEventsColumns: [{ id: "dataset-column" }],
        defaultVisibleFilteredEventsColumns: [
          "tier",
          "dataset-column",
          "unknown-column",
        ],
      },
      resetColumnFilters,
    });
    panel.fetchTierCountsForRecords = jest.fn();
    panel.setState = (nextState) => {
      panel.state = { ...panel.state, ...nextState };
    };

    panel.componentDidMount();

    expect(panel.state.selectedColumnKeys).toEqual([
      "tier",
      "dataset-column",
      "caller-column",
    ]);

    panel.state.selectedColumnKeys = ["gene"];
    panel.handleResetFilters();

    expect(resetColumnFilters).toHaveBeenCalledTimes(1);
    expect(panel.state.selectedColumnKeys).toEqual(["gene"]);

    panel.handleResetColumns();
    expect(resetColumnFilters).toHaveBeenCalledTimes(1);
    expect(panel.state.selectedColumnKeys).toEqual([
      "tier",
      "dataset-column",
      "caller-column",
    ]);
  });

  it("preserves a user's selection when callers recreate equivalent column props", () => {
    const previousProps = {
      additionalColumns: [{ key: "caller-column" }],
      data: {
        filteredEventsColumns: [{ id: "gene" }, { id: "tier" }],
      },
      dataset: {
        optionalFilteredEventsColumns: [{ id: "dataset-column" }],
        defaultVisibleFilteredEventsColumns: ["tier", "dataset-column"],
      },
    };
    const panel = new FilteredEventsListPanel(previousProps);
    panel.state = { ...panel.state, selectedColumnKeys: ["gene"] };
    panel.initializeSelectedColumns = jest.fn();
    panel.fetchTierCountsForRecords = jest.fn();
    const previousState = { ...panel.state };

    panel.props = {
      ...previousProps,
      additionalColumns: [{ key: "caller-column" }],
      data: {
        filteredEventsColumns: [{ id: "gene" }, { id: "tier" }],
      },
      dataset: {
        optionalFilteredEventsColumns: [{ id: "dataset-column" }],
        defaultVisibleFilteredEventsColumns: ["tier", "dataset-column"],
      },
    };
    panel.componentDidUpdate(previousProps, previousState);

    expect(panel.initializeSelectedColumns).not.toHaveBeenCalled();
    expect(panel.state.selectedColumnKeys).toEqual(["gene"]);
  });

  it("reapplies defaults when the effective column configuration changes", () => {
    const previousProps = {
      additionalColumns: [],
      data: { filteredEventsColumns: [{ id: "gene" }, { id: "tier" }] },
      dataset: { defaultVisibleFilteredEventsColumns: ["gene"] },
    };
    const panel = new FilteredEventsListPanel(previousProps);
    panel.initializeSelectedColumns = jest.fn();
    panel.fetchTierCountsForRecords = jest.fn();
    const previousState = { ...panel.state };

    panel.props = {
      ...previousProps,
      dataset: { defaultVisibleFilteredEventsColumns: ["tier"] },
    };
    panel.componentDidUpdate(previousProps, previousState);

    expect(panel.initializeSelectedColumns).toHaveBeenCalledTimes(1);
  });

  it("renders dataset columns in the configured default order", () => {
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", title: "Gene", width: 120 },
      { key: "tier", title: "Tier", width: 120 },
      { key: "dataset-column", title: "Dataset", width: 120 },
    ]);
    const panel = new FilteredEventsListPanel({
      t: (key) => key,
      id: "case-1",
      filteredEvents: [],
      originalFilteredEvents: [],
      selectedFilteredEvent: null,
      selectedEventUids: [],
      columnFilters: {},
      viewMode: "detail",
      loading: false,
      error: null,
      missing: false,
      selectFilteredEvent: jest.fn(),
      setSelectedEventUids: jest.fn(),
      additionalColumns: [
        { key: "caller-column", title: "Caller", width: 120 },
      ],
      data: {
        filteredEventsColumns: [
          { id: "gene" },
          { id: "tier" },
          { id: "dataset-column" },
        ],
      },
      dataset: {
        id: "dataset-1",
        defaultVisibleFilteredEventsColumns: [
          "dataset-column",
          "tier",
          "gene",
        ],
      },
      inViewport: true,
    });
    panel.state = {
      ...panel.state,
      selectedColumnKeys: [
        "dataset-column",
        "tier",
        "gene",
        "caller-column",
      ],
    };

    const table = findElementByType(panel.render(), "Table");

    expect(table.props.columns.map(({ key }) => key)).toEqual([
      "select",
      "caller-column",
      "dataset-column",
      "tier",
      "gene",
    ]);
  });
});

describe("FilteredEventsListPanel header interactions", () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["performance"] }));
  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  function makePanel() {
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", title: "Gene", width: 164, sorter: true },
      { key: "tier", title: "Tier", width: 120, sorter: true },
      { key: "pinned", title: "Pinned", width: 120, fixed: "left" },
      { key: "location", title: "Location", width: 200 },
    ]);
    const panel = new FilteredEventsListPanel({
      t: (key) => key,
      filteredEvents: [], originalFilteredEvents: [], selectedEventUids: [],
      additionalColumns: [{ key: "caller", title: "Caller", width: 120, sorter: true }],
      data: { filteredEventsColumns: ["gene", "tier", "pinned", "location"].map((id) => ({ id })) },
      dataset: {}, inViewport: true, columnFilters: {},
      resetColumnFilters: jest.fn(), setColumnFilters: jest.fn(),
    });
    panel.setState = (update) => {
      panel.state = { ...panel.state, ...(typeof update === "function" ? update(panel.state) : update) };
    };
    panel.componentDidMount();
    return panel;
  }

  const table = (panel) => findElementByType(panel.render(), "Table");
  const keys = (panel) => table(panel).props.columns.map((column) => column.key);
  const header = (panel, key) => {
    const column = table(panel).props.columns.find((item) => item.key === key);
    return column.onHeaderCell?.(column) || {};
  };

  it("gives data/caller/fixed titles a short hover label without enclosing pin or selection controls", () => {
    const panel = makePanel();
    const longTitle = "A long translated annotation title that stays available on hover";
    const onFilter = jest.fn();
    const filters = [{ text: "A", value: "A" }];
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", title: longTitle, width: 236, sorter: true, filters, onFilter },
      { key: "pinned", title: "Pinned", width: 120, fixed: "left" },
      { key: "location", title: "Location", width: 200 },
    ]);
    const columns = table(panel).props.columns;
    for (const key of ["gene", "pinned", "location", "caller"]) {
      const column = columns.find((item) => item.key === key);
      const title = findElementByType(column.title, ColumnTitle);
      expect(title.props.title).toBe({ gene: longTitle, pinned: "Pinned", location: "Location", caller: "Caller" }[key]);
      expect(findElementByType(title, ColumnPinControl)).toBeNull();
      expect(header(panel, key).headerLabel).toBe(title.props.title);
    }
    const gene = columns.find((column) => column.key === "gene");
    expect(findElementByType(gene.title, ColumnPinControl)).not.toBeNull();
    expect(gene.filters).toBe(filters);
    expect(gene.onFilter).toBe(onFilter);
    expect(gene.sortIcon({ sortOrder: "ascend" }).props.title).toBe(longTitle);
    expect(header(panel, "gene").onColumnDragStart).toEqual(expect.any(Function));
    header(panel, "gene").onResizeStop(null, { size: { width: 100 } });
    expect(table(panel).props.columns.find((column) => column.key === "gene").width).toBe(MIN_COLUMN_WIDTH);
    expect(findElementByType(columns.find((column) => column.key === "select").title, ColumnTitle)).toBeNull();
  });

  it("preserves caller title render callbacks and their AntD arguments", () => {
    const panel = makePanel();
    const title = <span>A caller-provided <strong>title</strong></span>;
    const renderTitle = jest.fn(() => title);
    panel.props.additionalColumns[0].title = renderTitle;
    const column = table(panel).props.columns.find((item) => item.key === "caller");
    const titleProps = { sortOrder: "ascend" };
    const rendered = column.title(titleProps);
    expect(renderTitle).toHaveBeenCalledWith(titleProps);
    expect(rendered.type).toBe(ColumnTitle);
    expect(rendered.props.title).toBe(title);
  });

  it("moves real data headers while report, caller, and pinned columns stay put", () => {
    const panel = makePanel();
    expect(keys(panel)).toEqual(["select", "caller", "gene", "tier", "pinned", "location"]);
    for (const key of ["select", "caller", "pinned"]) {
      expect(header(panel, key).onColumnDragStart).toBeUndefined();
    }
    header(panel, "gene").onColumnDragStart("gene");
    expect(header(panel, "location").draggingColumnKey).toBe("gene");
    header(panel, "location").onColumnDrop("location");
    expect(keys(panel)).toEqual(["select", "caller", "tier", "location", "pinned", "gene"]);
    expect(panel.state.draggingColumnKey).toBeNull();
  });

  it("toggles header pins without sorting and restores base order on unpin", () => {
    const panel = makePanel();
    const pin = (key) => findElementByType(table(panel).props.columns.find((column) => column.key === key).title, ColumnPinControl);
    expect(pin("caller")).toBeNull();
    expect(pin("select")).toBeNull();
    expect(pin("pinned")).toBeNull();
    expect(pin("gene").props.pinned).toBe(false);
    header(panel, "gene").onColumnDragStart("gene");
    pin("gene").props.onToggle("gene");
    expect(panel.state.draggingColumnKey).toBeNull();
    expect(pin("gene").props.pinned).toBe(true);
    expect(keys(panel)).toEqual(["select", "pinned", "gene", "caller", "tier", "location"]);
    const gene = table(panel).props.columns.find((column) => column.key === "gene");
    expect(gene.fixed).toBe("left");
    expect(header(panel, "gene").onColumnDragStart).toBeUndefined();
    header(panel, "gene").onResizeStop(null, { size: { width: 320 } });
    expect(table(panel).props.columns.find((column) => column.key === "gene").width).toBe(320);
    expect(panel.state.sortState).toEqual({ columnKey: null, order: null });
    expect(panel.props.setColumnFilters).not.toHaveBeenCalled();
    pin("gene").props.onToggle("gene");
    expect(keys(panel)).toEqual(["select", "caller", "gene", "tier", "pinned", "location"]);
    expect(header(panel, "gene").onColumnDragStart).toEqual(expect.any(Function));
  });

  it("keeps multiple pins through hide/show and reorders only unpinned columns", () => {
    const panel = makePanel();
    panel.handleColumnPinToggle("tier");
    panel.handleColumnPinToggle("gene");
    expect(keys(panel)).toEqual(["select", "pinned", "gene", "tier", "caller", "location"]);
    panel.handleColumnSelectionChange(["caller", "tier", "location"]);
    expect(keys(panel)).toEqual(["select", "tier", "caller", "location"]);
    panel.handleColumnSelectionChange(["caller", "gene", "tier", "location"]);
    expect(keys(panel)).toEqual(["select", "gene", "tier", "caller", "location"]);
    panel.handleColumnPinToggle("tier");
    header(panel, "location").onColumnDragStart("location");
    header(panel, "tier").onColumnDrop("tier");
    expect(keys(panel)).toEqual(["select", "gene", "caller", "location", "tier"]);
    expect(panel.state.pinnedColumnKeys).toEqual(["gene"]);
    panel.handleColumnPinToggle("gene");
    expect(keys(panel)).toEqual(["select", "caller", "location", "tier", "gene"]);
  });

  it("reveals pin controls only on header hover or keyboard focus", () => {
    const styles = jest.requireActual("./index.style").default.componentStyle.rules.join("");
    expect(styles).toMatch(/\.filtered-events-pin-control\s*\{[^}]*opacity: 0;[^}]*pointer-events: none/);
    expect(styles).toMatch(/th:hover \.filtered-events-pin-control,[^{]*\.filtered-events-pin-control:focus-visible\s*\{[^}]*opacity: 1;[^}]*pointer-events: auto/);
    expect(styles).not.toContain(".filtered-events-pin-control:focus {");
    expect(styles).toMatch(/\.ant-table-cell-fix-left \.filtered-events-resize-handle\s*\{[^}]*right: 0/);
  });

  it("preserves order, widths, sorting and page size across hide/show and equivalent props", () => {
    const panel = makePanel();
    header(panel, "location").onColumnDragStart("location");
    header(panel, "gene").onColumnDrop("gene");
    panel.handleColumnResizeStop("gene")(null, { size: { width: 290 } });
    panel.handleTableChange({ pageSize: 10 }, { tier: [1] }, { columnKey: "gene", order: "descend" });
    panel.handleColumnSelectionChange(["gene", "caller", "pinned", "location"]);
    panel.handleColumnSelectionChange(["gene", "tier", "caller", "pinned", "location"]);
    panel.componentDidUpdate({ ...panel.props });
    expect(keys(panel)).toEqual(["select", "caller", "location", "gene", "pinned", "tier"]);
    const gene = table(panel).props.columns.find((column) => column.key === "gene");
    expect(gene.width).toBe(290);
    expect(gene.sortOrder).toBe("descend");
    expect(table(panel).props.pagination).toMatchObject({ pageSize: 10 });
    expect(panel.props.setColumnFilters).toHaveBeenCalledWith({ tier: [1] });
  });

  it("offers a matching Reset Columns link button immediately beside the column selector", () => {
    const panel = makePanel();
    const controls = findElementByType(panel.render(), "Col", (element) =>
      element.props.className === "filtered-events-column-controls"
    );
    const [selector, resetColumns] = React.Children.toArray(controls.props.children);
    const resetFilters = findElementByType(panel.render(), "Button", (element) =>
      element.props.onClick === panel.handleResetFilters
    );
    expect(selector.props.mode).toBe("multiple");
    expect(resetColumns.type).toBe("Button");
    expect(resetColumns.props).toMatchObject({
      type: "link",
      children: "components.filtered-events-panel.reset-columns",
      onClick: panel.handleResetColumns,
    });
    expect(resetColumns.props.type).toBe(resetFilters.props.type);
    expect(resetColumns.props.size).toBe(resetFilters.props.size);
    expect(resetColumns.props.onClick).not.toBe(resetFilters.props.onClick);
  });

  it("resets user order and drag state with Reset Columns/configuration without losing pagination", () => {
    const panel = makePanel();
    header(panel, "gene").onColumnDragStart("gene");
    header(panel, "location").onColumnDrop("location");
    panel.state.pageSize = 10;
    panel.handleResetColumns();
    expect(keys(panel)).toEqual(["select", "caller", "gene", "tier", "pinned", "location"]);
    expect(panel.state.columnOrderKeys).toEqual([]);
    header(panel, "gene").onColumnDragStart("gene");
    const previousProps = panel.props;
    panel.props = { ...panel.props, dataset: { defaultVisibleFilteredEventsColumns: ["location", "gene"] } };
    panel.componentDidUpdate(previousProps);
    expect(keys(panel)).toEqual(["select", "caller", "location", "gene"]);
    expect(panel.state.draggingColumnKey).toBeNull();
    expect(panel.state.pageSize).toBe(10);
  });

  it("installs chevron-only sorting even on caller columns and independent resize handlers", () => {
    const panel = makePanel();
    for (const key of ["gene", "tier", "caller"]) {
      const column = table(panel).props.columns.find((item) => item.key === key);
      expect(header(panel, key).sortControlOnly).toBe(true);
      const control = column.sortIcon({ sortOrder: "ascend" });
      expect(control.type).toBe(ColumnSortControl);
      expect(control.props.sortOrder).toBe("ascend");
      expect(control.props.title).toBe({ gene: "Gene", tier: "Tier", caller: "Caller" }[key]);
    }
    expect(header(panel, "location").sortControlOnly).toBe(false);
    header(panel, "gene").onResize(null, { size: { width: 310 } });
    expect(panel.state.sortState).toEqual({ columnKey: null, order: null });
    header(panel, "gene").onColumnDragStart("gene");
    header(panel, "gene").onColumnDragEnd();
    expect(panel.state.draggingColumnKey).toBeNull();
    expect(keys(panel)).toEqual(["select", "caller", "gene", "tier", "pinned", "location"]);
  });

  const dragEvent = () => ({
    target: { closest: () => null },
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
    dataTransfer: { setData: jest.fn(), getData: jest.fn(() => "gene") },
  });
  const makeHeader = (panel, key) => {
    const title = new ResizableTitle(header(panel, key));
    title.setState = (update) => { title.state = { ...title.state, ...update }; };
    title.componentDidMount();
    return title;
  };
  const expectForeignDropIgnored = (panel, previousOrder) => {
    const target = makeHeader(panel, "location");
    const event = dragEvent();
    target.handleDragOver(event);
    target.handleDrop(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.getData).not.toHaveBeenCalled();
    expect(keys(panel)).toEqual(previousOrder);
    target.componentWillUnmount();
  };

  it("cancels a removed source header so a foreign drop after remount cannot reorder", () => {
    const panel = makePanel();
    const previousOrder = keys(panel);
    const source = makeHeader(panel, "gene");
    source.handleDragStart(dragEvent());
    expect(panel.state.draggingColumnKey).toBe("gene");
    source.componentWillUnmount();
    expect(panel.state.draggingColumnKey).toBeNull();
    expectForeignDropIgnored(panel, previousOrder);
  });

  it.each([
    ["loading", { loading: true }],
    ["out of viewport", { inViewport: false }],
    ["missing", { missing: true }],
    ["error", { error: new Error("unavailable") }],
    ["event selection changes", { selectedFilteredEvent: { uid: "selected" } }],
  ])("cancels active drag when %s, before returning to a fresh header", (_, changedProps) => {
    const panel = makePanel();
    const previousOrder = keys(panel);
    header(panel, "gene").onColumnDragStart("gene");
    const previousProps = panel.props;
    panel.props = { ...previousProps, ...changedProps };
    panel.componentDidUpdate(previousProps);
    expect(panel.state.draggingColumnKey).toBeNull();
    const unavailableProps = panel.props;
    panel.props = previousProps;
    panel.componentDidUpdate(unavailableProps);
    expectForeignDropIgnored(panel, previousOrder);
  });

  it("cancels on column visibility, event-type and table changes without resetting user order", () => {
    const panel = makePanel();
    header(panel, "tier").onColumnDragStart("tier");
    header(panel, "gene").onColumnDrop("gene");
    const previousOrder = keys(panel);
    const selectedKeys = panel.state.selectedColumnKeys;
    header(panel, "gene").onColumnDragStart("gene");
    panel.handleColumnSelectionChange(selectedKeys.filter((key) => key !== "gene"));
    expect(panel.state.draggingColumnKey).toBeNull();
    panel.handleColumnSelectionChange(selectedKeys);
    expectForeignDropIgnored(panel, previousOrder);
    header(panel, "gene").onColumnDragStart("gene");
    panel.handleSegmentedChange("snv");
    expect(panel.state.draggingColumnKey).toBeNull();
    header(panel, "gene").onColumnDragStart("gene");
    panel.handleTableChange({ pageSize: 10 }, {}, { columnKey: "tier", order: "ascend" });
    expect(panel.state.draggingColumnKey).toBeNull();
    expectForeignDropIgnored(panel, previousOrder);
  });

  it("ignores child cleanup during parent teardown, but accepts it after a StrictMode remount", () => {
    const panel = makePanel();
    const source = makeHeader(panel, "gene");
    source.handleDragStart(dragEvent());
    panel.componentWillUnmount();
    const setState = panel.setState;
    panel.setState = jest.fn(setState);
    source.componentWillUnmount();
    expect(panel.setState).not.toHaveBeenCalled();
    panel.componentDidMount();
    expect(panel.state.draggingColumnKey).toBeNull();
    const nextSource = makeHeader(panel, "gene");
    nextSource.handleDragStart(dragEvent());
    nextSource.componentWillUnmount();
    expect(panel.state.draggingColumnKey).toBeNull();
  });

  it("uses the table's native horizontal scrollbar and native pagination", () => {
    const panel = makePanel();
    panel.props = { ...panel.props, filteredEvents: [{ uid: "event", eventType: "snv" }] };
    const table = findElementByType(panel.render(), "Table");

    expect(table.props.pagination).toEqual({ current: 1, pageSize: 50 });
    expect(table.props.scroll).toEqual({ x: expect.any(Number), y: 500 });
    expect(table.props.scroll.x).toBeGreaterThan(0);
    expect(table.props.dataSource).toBe(panel.props.filteredEvents);
    expect(findElementByType(panel.render(), "Slider")).toBeNull();
  });

  it("styles both native scrollbars at rest instead of relying on an overlay scrollbar gutter", () => {
    const Wrapper = jest.requireActual("./index.style").default;
    const styles = Wrapper.componentStyle.rules.join("");

    expect(styles).toMatch(/\.ant-table-body,[^{]*\.ant-table-content\s*\{[^}]*overflow-x: scroll !important/);
    expect(styles).toMatch(/\.ant-table-body,[^{]*\.ant-table-content\s*\{[^}]*scrollbar-gutter: stable/);
    expect(styles).toMatch(/\.ant-table-body\s*\{[^}]*overflow-y: scroll !important/);
    expect(styles).toMatch(/&::-webkit-scrollbar\s*\{[^}]*width: 12px;[^}]*height: 12px/);
    expect(styles).toMatch(/&::-webkit-scrollbar-thumb\s*\{[^}]*background: #8c8c8c/);
    expect(styles).toMatch(/&::-webkit-scrollbar-track,[^{]*&::-webkit-scrollbar-corner\s*\{[^}]*background: #f0f0f0/);
    // Non-auto standard scrollbar styles override WebKit pseudo-elements in Chrome.
    expect(styles).toContain("scrollbar-width: auto");
    expect(styles).toContain("scrollbar-color: auto");
    expect(styles).not.toContain("horizontal-scroll-controls");
  });

  it("updates the table's native overflow width after a column resize", () => {
    const panel = makePanel();
    const before = findElementByType(panel.render(), "Table");
    panel.handleColumnResizeStop("gene")(null, { size: { width: 400 } });
    const after = findElementByType(panel.render(), "Table");

    expect(after.props.scroll.x).toBeGreaterThan(before.props.scroll.x);
  });
});

describe("FilteredEventsListPanel resize commits", () => {
  let panel;

  beforeEach(() => {
    panel = new FilteredEventsListPanel({});
    panel.setState = jest.fn((update) => {
      panel.state = {
        ...panel.state,
        ...(typeof update === "function" ? update(panel.state) : update),
      };
    });
  });

  afterEach(() => panel.componentWillUnmount());

  it("stages rapid drag widths without rerendering and commits the latest width once on stop", () => {
    panel.state.columnWidths = { location: 250 };
    const resize = panel.handleColumnResize("gene");
    [180, 210, 290, 360].forEach((width) => resize(null, { size: { width } }));

    expect(panel.setState).not.toHaveBeenCalled();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 410 } });
    expect(panel.setState).toHaveBeenCalledTimes(1);
    expect(panel.state.columnWidths).toEqual({ gene: 410, location: 250 });
  });

  it("ignores invalid widths and clamps the final committed width", () => {
    const resize = panel.handleColumnResize("gene");
    [NaN, Infinity, undefined].forEach((width) => resize(null, { size: { width } }));
    expect(panel.setState).not.toHaveBeenCalled();

    panel.handleColumnResizeStop("gene")(null, { size: { width: -20 } });
    expect(panel.state.columnWidths.gene).toBe(MIN_COLUMN_WIDTH);
  });

  it("discards staged widths on unmount and accepts a fresh commit after remount", () => {
    panel.handleColumnResize("gene")(null, { size: { width: 260 } });
    panel.componentWillUnmount();
    panel.handleColumnResizeStop("gene")(null, { size: { width: 300 } });
    expect(panel.setState).not.toHaveBeenCalled();

    panel.componentDidMount();
    panel.setState.mockClear();
    panel.handleColumnResizeStop("tier")(null, { size: { width: 140 } });
    expect(panel.setState).toHaveBeenCalledTimes(1);
    expect(panel.state.columnWidths).toEqual({ tier: 140 });
  });
});

describe("FilteredEventsListPanel review navigation", () => {
  const makePanel = () => {
    const records = Array.from({ length: 65 }, (_, i) => ({ uid: `event-${i}`, gene: `GENE${String(i).padStart(2, "0")}`, variant: `p.V${i}A`, eventType: "snv", tier: i % 2 ? 2 : 1 }));
    const panel = new FilteredEventsListPanel({
      t: key => key, id: "review-case", dataset: { id: "review-dataset" },
      filteredEvents: records, originalFilteredEvents: records, selectedFilteredEvent: null,
      selectedEventUids: [], columnFilters: {}, viewMode: "tracks", inViewport: true,
      data: { filteredEventsColumns: [{ id: "gene" }, { id: "tier" }] }, additionalColumns: [],
      selectFilteredEvent: jest.fn(), setColumnFilters: jest.fn(), setSelectedEventUids: jest.fn(), resetColumnFilters: jest.fn(),
    });
    panel.setState = (update, callback) => {
      panel.state = { ...panel.state, ...(typeof update === "function" ? update(panel.state, panel.props) : update) };
      callback?.();
    };
    panel.state.selectedColumnKeys = ["gene", "tier"];
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", sorter: { compare: (a, b) => a.gene.localeCompare(b.gene) } },
      { key: "tier" },
    ]);
    return panel;
  };
  const tablePosition = () => {
    const body = { scrollTop: 350, scrollLeft: 180, querySelectorAll: () => [] };
    const container = { querySelector: () => body, getBoundingClientRect: () => ({ height: 620 }) };
    return { body, container };
  };

  it("restores the controlled page and both offsets after opening and closing without navigation", () => {
    const panel = makePanel();
    panel.handleTableChange({ current: 3, pageSize: 10 }, {}, {});
    const { body, container } = tablePosition();
    panel.setTableContainer(container);
    panel.handleSelectFilteredEvent(panel.props.filteredEvents[24], "tracks");
    expect(panel.props.selectFilteredEvent).toHaveBeenCalledWith(panel.props.filteredEvents[24], "tracks");
    panel.props = { ...panel.props, selectedFilteredEvent: panel.props.filteredEvents[24] };
    panel.handleFilteredEventDetailsModalOpenChange(true);
    expect(panel.tableReviewPosition).toMatchObject({ top: 350, left: 180, height: 620, targetKey: null });
    const previous = panel.props;
    panel.props = { ...previous, selectedFilteredEvent: null };
    body.scrollTop = 0; body.scrollLeft = 0;
    panel.componentDidUpdate(previous);
    expect(panel.state.currentPage).toBe(3);
    expect(body.scrollTop).toBe(350);
    expect(body.scrollLeft).toBe(180);
    expect(findElementByType(panel.render(), "Table").props.pagination).toEqual({ current: 3, pageSize: 10 });
  });

  it("moves the page with modal navigation and dispatches the active tab, without changing report selection", () => {
    const panel = makePanel();
    const records = panel.props.filteredEvents;
    panel.handleNavigateEvent(records[50], "variantQc", records);
    expect(panel.state.currentPage).toBe(2);
    expect(panel.props.selectFilteredEvent).toHaveBeenCalledWith(records[50], "variantQc");
    expect(panel.tableReviewPosition.targetKey).toContain("event-50");
    panel.handleNavigateEvent(records[49], "plots", records);
    expect(panel.state.currentPage).toBe(1);
    expect(panel.props.selectFilteredEvent).toHaveBeenLastCalledWith(records[49], "plots");
    panel.handleNavigateEvent(null, "plots", records);
    panel.handleNavigateEvent({ uid: "filtered-out" }, "plots", records);
    expect(panel.props.selectFilteredEvent).toHaveBeenCalledTimes(2);
    expect(panel.props.setSelectedEventUids).not.toHaveBeenCalled();
  });

  it("supplies neighbors from the filtered and sorted result, not raw records or just one page", () => {
    const panel = makePanel();
    const records = panel.props.filteredEvents;
    panel.props = { ...panel.props, selectedFilteredEvent: records[32] };
    panel.state.sortState = { columnKey: "gene", order: "descend" };
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", sorter: { compare: (a, b) => a.gene.localeCompare(b.gene) } },
      { key: "tier", filters: [{ value: 1 }], filteredValue: [1], onFilter: (value, row) => row.tier === value },
    ]);
    const previousDocument = global.document;
    global.document = { body: {} };
    try {
      createPortal.mockClear(); panel.render();
      const modal = createPortal.mock.calls[0][0];
      expect(modal.props.navigation).toMatchObject({ total: 33, previous: records[34], next: records[30] });
      modal.props.onNavigate(records[30], "plots");
      expect(panel.props.selectFilteredEvent).toHaveBeenCalledWith(records[30], "plots");
    } finally { global.document = previousDocument; }
  });

  it("captures a fresh opening position and never applies an old case snapshot to a new table ref", () => {
    const panel = makePanel();
    const { container, body } = tablePosition();
    panel.tableContainer = container;
    panel.handleSelectFilteredEvent(panel.props.filteredEvents[0], "detail");
    body.scrollTop = 420;
    panel.handleSelectFilteredEvent(panel.props.filteredEvents[1], "detail");
    expect(panel.tableReviewPosition.top).toBe(420);
    panel.props = { ...panel.props, id: "new-case" };
    body.scrollTop = 0;
    panel.setTableContainer(container);
    expect(body.scrollTop).toBe(0);
    expect(panel.tableReviewPosition).toBeNull();
  });

  it("cancels deferred restoration when the case changes or the panel unmounts", () => {
    const panel = makePanel();
    const { container, body } = tablePosition();
    const oldWindow = global.window;
    let restore;
    global.window = {
      requestAnimationFrame: jest.fn(callback => { restore = callback; return 7; }),
      cancelAnimationFrame: jest.fn(), removeEventListener: jest.fn(),
    };
    try {
      panel.tableReviewPosition = { top: 120, left: 90 };
      panel.setTableContainer(container);
      expect(body.scrollTop).toBe(120);
      const previous = panel.props;
      panel.props = { ...previous, dataset: { id: "another-dataset" } };
      panel.componentDidUpdate(previous);
      expect(global.window.cancelAnimationFrame).toHaveBeenCalledWith(7);
      body.scrollTop = 5; restore();
      expect(body.scrollTop).toBe(5);
      panel.tableReviewPosition = { top: 100, left: 80 };
      panel.restoreReviewPosition();
      panel.componentWillUnmount();
      body.scrollTop = 10; restore();
      expect(body.scrollTop).toBe(10);
    } finally { global.window = oldWindow; }
  });

  it("discards old position on case/dataset change and resets the page on filter/type reset", () => {
    const panel = makePanel();
    panel.state.currentPage = 4;
    panel.tableReviewPosition = { top: 99, left: 25 };
    const previous = panel.props;
    panel.props = { ...previous, id: "other-case" };
    panel.componentDidUpdate(previous);
    expect(panel.state.currentPage).toBe(1);
    expect(panel.tableReviewPosition).toBeNull();
    panel.state.currentPage = 3;
    panel.handleSegmentedChange("fusion");
    expect(panel.state.currentPage).toBe(1);
    panel.state.currentPage = 3;
    panel.handleResetFilters();
    expect(panel.state.currentPage).toBe(1);
  });
});

describe("FilteredEventsListPanel personal review status", () => {
  let oldWindow; let oldDocument; let storage; let panels;
  const records = [{ uid: "one", gene: "TP53", variant: "p.V1A", eventType: "snv" },
    { uid: "two", gene: "KRAS", variant: "p.G12D", eventType: "snv" }];
  const key = record => getEventNavigationKey(record);
  beforeEach(() => {
    oldWindow = global.window; oldDocument = global.document; panels = [];
    const items = new Map();
    storage = { getItem: jest.fn(key => items.get(key) ?? null), setItem: jest.fn((key, value) => items.set(key, value)) };
    global.window = { localStorage: storage, addEventListener: jest.fn(), removeEventListener: jest.fn() };
    global.document = { body: {} };
    getCurrentUserId.mockReturnValue("alice");
    buildColumnsFromSettings.mockReturnValue([]);
  });
  afterEach(() => {
    panels.forEach(panel => panel.componentWillUnmount());
    userAuthRepository.emitter.removeAllListeners(); getCurrentUserId.mockReturnValue(null);
    global.window = oldWindow; global.document = oldDocument;
  });
  const makePanel = (overrides = {}) => {
    const panel = new FilteredEventsListPanel({ t: key => key, id: "case", dataset: { id: "dataset" },
      filteredEvents: records, selectedFilteredEvent: null, selectedEventUids: [], columnFilters: {},
      data: { filteredEventsColumns: [] }, inViewport: true, additionalColumns: [],
      selectFilteredEvent: jest.fn(), setSelectedEventUids: jest.fn(), ...overrides });
    panel.setState = (update, callback) => {
      panel.state = { ...panel.state, ...(typeof update === "function" ? update(panel.state, panel.props) : update) }; callback?.();
    };
    panel.componentDidMount(); panels.push(panel); return panel;
  };
  const open = (panel, record = records[0]) => {
    panel.props = { ...panel.props, selectedFilteredEvent: record };
    panel.handleFilteredEventDetailsModalOpenChange(true);
  };
  it("marks only after presentation and preserves manual clearing on reopening and remount", () => {
    const panel = makePanel();
    panel.handleSelectFilteredEvent(records[0], "detail");
    expect(panel.state.reviewStatus).toEqual({});
    open(panel);
    expect(panel.state.reviewStatus[key(records[0])]).toBe(true);
    expect(panel.state.currentReviewKey).toBe(key(records[0]));
    expect(panel.getEventRowClassName(records[0])).toContain("filtered-events-event-reviewed");
    panel.handleReviewedChange(records[0], false);
    const previous = panel.props; panel.props = { ...previous, selectedFilteredEvent: null }; panel.componentDidUpdate(previous);
    open(panel);
    expect(panel.state.reviewStatus[key(records[0])]).toBe(false);
    expect(makePanel().state.reviewStatus[key(records[0])]).toBe(false);
    const cached = readVariantReviewStatus(panel.state.reviewStorageKey, storage);
    expect(cached[key(records[0])]).toBe(false);
    expect(panel.props.setSelectedEventUids).not.toHaveBeenCalled();
  });
  it("marks neighbors, keeps the last current row on close and exposes synced report controls", () => {
    const panel = makePanel({ selectedEventUids: ["one"] }); open(panel);
    createPortal.mockClear(); panel.render();
    let modal = createPortal.mock.calls[0][0];
    expect(modal.props).toMatchObject({ reportSelected: true, reviewed: true });
    modal.props.onReportChange(false);
    expect(panel.props.setSelectedEventUids).toHaveBeenLastCalledWith([]);
    const previous = panel.props; panel.props = { ...previous, selectedFilteredEvent: records[1], selectedEventUids: [] };
    panel.componentDidUpdate(previous);
    expect(panel.state.reviewStatus[key(records[1])]).toBe(true);
    expect(panel.state.currentReviewKey).toBe(key(records[1]));
    createPortal.mockClear(); panel.render(); modal = createPortal.mock.calls[0][0];
    expect(modal.props.reportSelected).toBe(false); modal.props.onReportChange(true);
    expect(panel.props.setSelectedEventUids).toHaveBeenLastCalledWith(["two"]);
    modal.props.onReviewedChange(false);
    expect(panel.state.reviewStatus[key(records[1])]).toBe(false);
    const opened = panel.props; panel.props = { ...opened, selectedFilteredEvent: null }; panel.componentDidUpdate(opened);
    expect(panel.getEventRowClassName(records[1])).toContain("filtered-events-event-current");
    expect(panel.getEventRowClassName(records[1])).not.toContain("filtered-events-event-reviewed");
    expect(panel.getEventRowClassName(records[0])).toContain("filtered-events-event-reviewed");
  });
  it("isolates user, anonymous, case and dataset caches without affecting column layout", () => {
    const panel = makePanel(); open(panel); panel.handleReviewedChange(records[0], false);
    const aliceKey = panel.state.reviewStorageKey;
    panel.props = { ...panel.props, selectedFilteredEvent: null };
    getCurrentUserId.mockReturnValue("bob"); userAuthRepository.emitter.emit("userChanged", { userId: "bob" });
    expect(panel.state.reviewStatus).toEqual({});
    expect(panel.state.reviewStorageKey).not.toBe(aliceKey);
    open(panel); expect(panel.state.reviewStatus[key(records[0])]).toBe(true);
    panel.props = { ...panel.props, selectedFilteredEvent: null };
    getCurrentUserId.mockReturnValue(null); userAuthRepository.emitter.emit("userChanged", null);
    expect(panel.state.reviewStatus).toEqual({});
    getCurrentUserId.mockReturnValue("alice"); userAuthRepository.emitter.emit("userChanged", { userId: "alice" });
    expect(panel.state.reviewStatus[key(records[0])]).toBe(false);
    const previous = panel.props; panel.props = { ...previous, id: "other" }; panel.componentDidUpdate(previous);
    expect(panel.state.reviewStatus).toEqual({}); expect(panel.state.currentReviewKey).toBeNull();
    const otherCase = panel.props; panel.props = { ...otherCase, dataset: { id: "other" } }; panel.componentDidUpdate(otherCase);
    expect(panel.state.reviewStorageKey).toBe(getVariantReviewStorageKey({ userId: "alice", caseId: "other", datasetId: "other" }));
  });
  it("refreshes only the active namespace and cross-tab identity, and removes listeners", () => {
    const panel = makePanel();
    saveVariantReviewStatus(panel.state.reviewStorageKey, key(records[0]), false, storage);
    panel.handleColumnLayoutStorage({ key: "unrelated" }); expect(panel.state.reviewStatus).toEqual({});
    panel.handleColumnLayoutStorage({ key: panel.state.reviewStorageKey }); expect(panel.state.reviewStatus[key(records[0])]).toBe(false);
    getCurrentUserId.mockReturnValue("bob"); panel.handleColumnLayoutStorage({ key: "gOS_user" });
    expect(panel.state.reviewStatus).toEqual({});
    panel.componentWillUnmount(); expect(userAuthRepository.emitter.listenerCount("userChanged")).toBe(0);
    expect(global.window.removeEventListener).toHaveBeenCalledWith("storage", panel.handleColumnLayoutStorage);
    const before = panel.state; panel.handleReviewedChange(records[0], true); expect(panel.state).toBe(before);
  });
  it("fences the old case while loading and marks the new selection only when ready", () => {
    const panel = makePanel(); open(panel);
    const originalKey = panel.state.reviewStorageKey;
    const previous = panel.props;
    panel.props = { ...previous, id: "new-case", loading: true };
    panel.componentDidUpdate(previous);
    panel.handleReviewedChange(records[0], false);
    expect(panel.state.reviewStatus).toEqual({});
    expect(readVariantReviewStatus(originalKey, storage)[key(records[0])]).toBe(true);
    createPortal.mockClear(); panel.render();
    expect(createPortal.mock.calls[0][0].props.actionsDisabled).toBe(true);
    const loading = panel.props;
    panel.props = { ...loading, loading: false, selectedFilteredEvent: records[1] };
    panel.componentDidUpdate(loading);
    expect(panel.state.reviewStatus).toEqual({ [key(records[1])]: true });
    expect(panel.state.currentReviewKey).toBe(key(records[1]));
  });

  it("keeps review transient and reports storage failure, without marking loading records", () => {
    storage.setItem.mockImplementation(() => { throw new Error("full"); });
    const panel = makePanel({ loading: true }); open(panel);
    expect(panel.state.reviewStatus).toEqual({});
    const previous = panel.props; panel.props = { ...previous, loading: false }; panel.componentDidUpdate(previous);
    expect(panel.state.reviewStatus[key(records[0])]).toBe(true); expect(panel.state.reviewCacheError).toBe(true);
    panel.handleReviewedChange(records[0], false);
    expect(panel.state.reviewStatus[key(records[0])]).toBe(false);
    panel.handleReviewedChange({}, true); expect(Object.keys(panel.state.reviewStatus)).toHaveLength(1);
  });
});

describe("FilteredEventsListPanel pagination", () => {
  it("updates the controlled page size when the per-page selection changes", () => {
    const records = Array.from({ length: 60 }, (_, index) => ({
      uid: `event-${index}`,
      eventType: "snv",
    }));
    const setColumnFilters = jest.fn();
    buildColumnsFromSettings.mockReturnValue([]);
    const panel = new FilteredEventsListPanel({
      t: (key) => key,
      id: "case-1",
      filteredEvents: records,
      originalFilteredEvents: records,
      selectedFilteredEvent: null,
      selectedEventUids: [],
      columnFilters: {},
      viewMode: "detail",
      loading: false,
      error: null,
      missing: false,
      selectFilteredEvent: jest.fn(),
      setSelectedEventUids: jest.fn(),
      setColumnFilters,
      additionalColumns: [],
      data: { filteredEventsColumns: [] },
      dataset: { id: "dataset-1" },
      inViewport: true,
    });
    panel.setState = (update) => {
      const nextState =
        typeof update === "function"
          ? update(panel.state, panel.props)
          : update;
      panel.state = { ...panel.state, ...nextState };
    };

    const table = findElementByType(panel.render(), "Table");
    expect(table.props.pagination).toEqual({ current: 1, pageSize: 50 });
    expect(table.props.dataSource).toBe(records);

    table.props.onChange({ current: 1, pageSize: 10 }, {}, {});

    expect(panel.state.pageSize).toBe(10);
    expect(findElementByType(panel.render(), "Table").props.pagination).toMatchObject({
      pageSize: 10,
    });
  });
});

describe("FilteredEventsListPanel report selection", () => {
  it("renders a labeled fixed tri-state checkbox column outside resizable data columns", () => {
    const records = [
      { uid: "tier-1", tier: 1 },
      { uid: "tier-2", tier: "2" },
      { uid: "tier-3", tier: 3 },
      { uid: null, tier: 1 },
    ];
    const setSelectedEventUids = jest.fn();
    buildColumnsFromSettings.mockReturnValue([
      { key: "gene", title: "Gene", width: 140 },
    ]);
    const panel = new FilteredEventsListPanel({
      t: (key) => key,
      id: "case-1",
      filteredEvents: records,
      originalFilteredEvents: records,
      selectedFilteredEvent: null,
      selectedEventUids: ["tier-1"],
      columnFilters: {},
      viewMode: "detail",
      loading: false,
      error: null,
      missing: false,
      selectFilteredEvent: jest.fn(),
      setSelectedEventUids,
      additionalColumns: [],
      data: { filteredEventsColumns: [{ id: "gene" }] },
      dataset: { id: "dataset-1" },
      inViewport: true,
    });
    panel.state = {
      ...panel.state,
      selectedColumnKeys: ["gene"],
    };

    const table = findElementByType(panel.render(), "Table");
    const selectionColumn = table.props.columns[0];

    expect(selectionColumn).toMatchObject({
      key: "select",
      width: 150,
      fixed: "left",
      align: "center",
    });
    expect(selectionColumn.title).toMatchObject({
      type: "Checkbox",
      props: {
        checked: false,
        indeterminate: true,
        children: "components.filtered-events-panel.add-to-report",
      },
    });
    expect(table.props.columns[1].width).toBe(168); // Includes the header pin control.

    selectionColumn.title.props.onChange();
    expect(setSelectedEventUids).toHaveBeenCalledWith([
      "tier-1",
      "tier-2",
      "tier-3",
    ]);

    const { props: rowCheckboxProps } = selectionColumn.render(null, records[1]);
    rowCheckboxProps.onChange({ target: { checked: true } });
    expect(setSelectedEventUids).toHaveBeenLastCalledWith([
      "tier-1",
      "tier-2",
    ]);

    const { props: uidlessCheckboxProps } = selectionColumn.render(null, records[3]);
    expect(uidlessCheckboxProps.disabled).toBe(true);
    uidlessCheckboxProps.onChange({ target: { checked: true } });
    expect(setSelectedEventUids).toHaveBeenCalledTimes(2);

    panel.props = {
      ...panel.props,
      selectedEventUids: ["tier-1", "tier-2", "tier-3"],
    };
    expect(panel.getHeaderCheckboxState(records)).toEqual({
      checked: true,
      indeterminate: false,
    });

    panel.handleHeaderCheckboxChange(records);
    expect(setSelectedEventUids).toHaveBeenLastCalledWith([]);

    buildColumnsFromSettings.mockReturnValue([
      {
        key: "gene",
        title: "Gene",
        width: 140,
        filteredValue: ["missing"],
        onFilter: (value, record) => record.gene === value,
      },
    ]);
    setSelectedEventUids.mockClear();
    const emptyHeaderCheckbox = findElementByType(
      panel.render(),
      "Table"
    ).props.columns[0].title;

    expect(emptyHeaderCheckbox.props.disabled).toBe(true);
    emptyHeaderCheckbox.props.onChange();
    expect(setSelectedEventUids).not.toHaveBeenCalled();
  });

  it("selects every filtered row across pages and preserves rows hidden by filters", () => {
    const matchingRecords = Array.from({ length: 53 }, (_, index) => ({
      uid: `matching-${index}`,
      tier: (index % 3) + 1,
      group: "matching",
      eventType: "snv",
    }));
    const outsideSelected = {
      uid: "outside-selected",
      tier: 1,
      group: "outside",
      eventType: "snv",
    };
    const outsideUnselected = {
      uid: "outside-unselected",
      tier: 3,
      group: "matching",
      eventType: "cna",
    };
    const records = [
      ...matchingRecords,
      outsideSelected,
      outsideUnselected,
    ];
    const initiallySelected = records
      .filter((record) => +record.tier === 1 || +record.tier === 2)
      .map((record) => record.uid);
    const setSelectedEventUids = jest.fn();
    const filterColumns = [
      {
        key: "tier",
        title: "Tier",
        width: 120,
        filteredValue: [1, 2, 3],
        onFilter: (value, record) => +record.tier === +value,
      },
      {
        key: "group",
        title: "Group",
        width: 120,
        filteredValue: ["matching"],
        onFilter: (value, record) => record.group === value,
      },
    ];
    buildColumnsFromSettings.mockReturnValue(filterColumns);
    const panel = new FilteredEventsListPanel({
      t: (key) => key,
      id: "case-1",
      filteredEvents: records,
      originalFilteredEvents: records,
      selectedFilteredEvent: null,
      selectedEventUids: initiallySelected,
      columnFilters: { tier: [1, 2, 3], group: ["matching"] },
      viewMode: "detail",
      loading: false,
      error: null,
      missing: false,
      selectFilteredEvent: jest.fn(),
      setSelectedEventUids,
      additionalColumns: [],
      data: {
        filteredEventsColumns: [{ id: "tier" }, { id: "group" }],
      },
      dataset: { id: "dataset-1" },
      inViewport: true,
    });
    panel.state = {
      ...panel.state,
      eventType: "snv",
      selectedColumnKeys: ["tier", "group"],
    };

    const table = findElementByType(panel.render(), "Table");
    const headerCheckbox = table.props.columns[0].title;

    expect(table.props.pagination).toMatchObject({ pageSize: 50 });
    expect(headerCheckbox.props.checked).toBe(false);
    expect(headerCheckbox.props.indeterminate).toBe(true);

    headerCheckbox.props.onChange();

    const selectedAcrossPages = setSelectedEventUids.mock.calls[0][0];
    expect(new Set(selectedAcrossPages)).toEqual(
      new Set([
        ...matchingRecords.map((record) => record.uid),
        outsideSelected.uid,
      ])
    );
    expect(selectedAcrossPages).not.toContain(outsideUnselected.uid);

    panel.props = {
      ...panel.props,
      selectedEventUids: selectedAcrossPages,
    };
    headerCheckbox.props.onChange();
    expect(setSelectedEventUids).toHaveBeenLastCalledWith([
      outsideSelected.uid,
    ]);
  });
});

describe("FilteredEventsListPanel filtered event details presentation", () => {
  it.each(["tracks", "detail"])(
    "routes an id-less %s selection through FilteredEventDetailsModal after the table handoff",
    (viewMode) => {
      const selectedEvent = {
        uid: "17:7577568-17:7577568",
        gene: "TP53",
        location: "17:7577568-7577568 C>A",
        eventType: "snv",
      };
      const selectFilteredEvent = jest.fn();
      buildColumnsFromSettings.mockReturnValue([]);
      createPortal.mockClear();
      const previousDocument = global.document;
      global.document = { body: {} };

      const panel = new FilteredEventsListPanel({
        t: (key) => key,
        id: "case-1",
        filteredEvents: [selectedEvent],
        originalFilteredEvents: [selectedEvent],
        selectedFilteredEvent: selectedEvent,
        selectedEventUids: [],
        columnFilters: {},
        viewMode,
        loading: false,
        error: null,
        missing: false,
        selectFilteredEvent,
        setSelectedEventUids: jest.fn(),
        setColumnFilters: jest.fn(),
        resetColumnFilters: jest.fn(),
        additionalColumns: [],
        data: { filteredEventsColumns: [] },
        dataset: { id: "dataset-1" },
        inViewport: true,
      });
      panel.setState = (update) => {
        const nextState =
          typeof update === "function"
            ? update(panel.state, panel.props)
            : update;
        panel.state = { ...panel.state, ...nextState };
      };

      const view = panel.render();
      const openingTable = findElementByType(view, "Table");
      const filteredEventDetailsModal = createPortal.mock.calls[0][0];

      expect(openingTable).not.toBeNull();
      expect(openingTable.props.rowClassName(selectedEvent)).toBe(
        "filtered-events-event-row",
      );
      expect(filteredEventDetailsModal.type).toBe(
        "FilteredEventDetailsModal",
      );
      expect(filteredEventDetailsModal.props.open).toBe(true);
      expect(filteredEventDetailsModal.props.initialTab).toBe(viewMode);
      expect(filteredEventDetailsModal.props.record).toBe(selectedEvent);
      expect(filteredEventDetailsModal.props).not.toHaveProperty("title");
      expect(filteredEventDetailsModal.props).not.toHaveProperty(
        "selectedVariantId",
      );

      panel.handleColumnDragStart("gene");
      filteredEventDetailsModal.props.afterOpenChange(true);

      expect(panel.state.draggingColumnKey).toBeNull();
      expect(panel.state.filteredEventDetailsModalPresented).toBe(true);
      expect(findElementByType(panel.render(), "Table")).toBeNull();

      const previousProps = panel.props;
      panel.props = { ...panel.props, selectedFilteredEvent: null };
      panel.componentDidUpdate(previousProps);

      expect(panel.state.filteredEventDetailsModalPresented).toBe(false);
      global.document = previousDocument;
    },
  );
});

describe("FilteredEventsListPanel exact-event histogram", () => {
  it("renders weighted history without a current-user retier", () => {
    const record = {
      uid: "1:100-1:100",
      gene: "TP53",
      variant: "p.Arg1Gly / c.1A>G",
      type: "Missense",
    };
    const panel = new FilteredEventsListPanel({
      filteredEvents: [record],
      originalFilteredEvents: [{ ...record, tier: 2 }],
      tierCountsByEvent: {
        '["1:100-1:100","TP53","p.Arg1Gly / c.1A>G","Missense"]': {
          1: 7,
          2: 1,
          3: 0,
        },
      },
      interpretationsStatus: "succeeded",
    });

    const tooltip = panel.getTierTooltipContent(record);

    expect(tooltip.type).toBe("TierDistributionBarChart");
    expect(tooltip.props.tierCounts).toEqual({ 1: 7, 2: 1, 3: 0 });
    expect(tooltip.props.variant).toBe("p.Arg1Gly / c.1A>G");
  });
});
