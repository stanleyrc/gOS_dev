/** @jest-environment node */

import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { Tooltip } from "antd";
import ColumnTitle from "./columnTitle";
import Wrapper from "./index.style";

const fullTitle = "A very long translated annotation title that must remain available in full";

describe("short filtered-events column titles", () => {
  test("uses a fast custom tooltip on text only, without a native title or gesture handlers", () => {
    const tooltip = new ColumnTitle({ title: fullTitle }).render();
    expect(tooltip.type).toBe(Tooltip);
    expect(tooltip.props).toMatchObject({
      title: fullTitle,
      mouseEnterDelay: 0.05,
      mouseLeaveDelay: 0,
      styles: {
        root: { pointerEvents: "none" },
        body: { whiteSpace: "normal", overflowWrap: "anywhere" },
      },
    });
    const text = tooltip.props.children;
    expect(text.type).toBe("span");
    expect(text.props).toEqual({ className: "filtered-events-column-title-text", children: fullTitle });
    expect(renderToStaticMarkup(<ColumnTitle title={fullTitle} />)).not.toContain("title=");
  });

  test("retains full JSX titles in both the short line and tooltip", () => {
    const title = <span>Translated <strong>annotation label</strong></span>;
    const tooltip = new ColumnTitle({ title }).render();
    expect(tooltip.props.title).toBe(title);
    expect(tooltip.props.children.props.children).toBe(title);
  });

  test("bounds only the text to one ellipsized line and reserves independent controls", () => {
    const styles = Wrapper.componentStyle.rules.join("");
    const textRules = styles.match(/\.filtered-events-column-title-text\s*\{([^}]+)\}/)[1];
    for (const rule of ["display: block", "min-width: 2em", "max-width: 160px", "overflow: hidden", "text-overflow: ellipsis", "white-space: nowrap"]) {
      expect(textRules).toContain(rule);
    }
    expect(styles).toMatch(/\.ant-table-column-sorters\s*\{[^}]*min-width: 0/);
    expect(styles).toMatch(/\.ant-table-filter-trigger\s*\{[^}]*flex: none/);
    expect(styles).toMatch(/\.filtered-events-pin-control\s*\{[^}]*flex: none/);
    expect(styles).toMatch(/\.filtered-events-sort-control\s*\{[^}]*flex: none/);
    expect(styles).toMatch(/\.filtered-events-resizable-header\s*\{[^}]*overflow: visible/);
  });
});

describe("column title hover", () => {
  let dom;
  let root;
  let originalGlobals;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["performance"] });
    dom = new JSDOM("<!doctype html><body><div id='root'></div></body>", { pretendToBeVisual: true });
    const globals = {
      window: dom.window,
      document: dom.window.document,
      HTMLElement: dom.window.HTMLElement,
      SVGElement: dom.window.SVGElement,
      Element: dom.window.Element,
      ShadowRoot: dom.window.ShadowRoot,
      getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    originalGlobals = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(global, key)]));
    Object.entries(globals).forEach(([key, value]) => {
      Object.defineProperty(global, key, { configurable: true, writable: true, value });
    });
    root = createRoot(document.getElementById("root"));
  });

  afterEach(() => {
    act(() => root.unmount());
    act(() => jest.runOnlyPendingTimers());
    dom.window.close();
    Object.entries(originalGlobals).forEach(([key, descriptor]) => {
      if (descriptor) Object.defineProperty(global, key, descriptor);
      else delete global[key];
    });
    jest.useRealTimers();
  });

  test("shows the complete title after 50ms without swallowing click or drag events", async () => {
    const onClick = jest.fn();
    const onDragStart = jest.fn();
    // ReactDOM's render (not Testing Library) needs an explicit act boundary.
    // eslint-disable-next-line testing-library/no-unnecessary-act
    act(() => root.render(
      <div draggable onClick={onClick} onDragStart={onDragStart}>
        <ColumnTitle title={fullTitle} />
      </div>,
    ));
    const text = document.querySelector(".filtered-events-column-title-text");
    expect(text.getAttribute("title")).toBeNull();
    act(() => text.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true })));
    act(() => jest.advanceTimersByTime(49));
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(document.querySelector('[role="tooltip"]').textContent).toBe(fullTitle);
    expect(document.querySelector(".ant-tooltip").style.pointerEvents).toBe("none");
    act(() => {
      text.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      text.dispatchEvent(new window.Event("dragstart", { bubbles: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onDragStart).toHaveBeenCalledTimes(1);
    await act(async () => {
      text.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      jest.runOnlyPendingTimers();
    });
    expect(text.classList.contains("ant-tooltip-open")).toBe(false);
  });
});
