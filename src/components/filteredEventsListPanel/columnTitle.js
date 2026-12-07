import React, { Component } from "react";
import { Tooltip } from "antd";

export default class ColumnTitle extends Component {
  render() {
    const { title } = this.props;
    return (
      <Tooltip
        title={title}
        mouseEnterDelay={0.05}
        mouseLeaveDelay={0}
        styles={{
          root: { pointerEvents: "none" },
          body: { whiteSpace: "normal", overflowWrap: "anywhere" },
        }}
      >
        <span className="filtered-events-column-title-text">{title}</span>
      </Tooltip>
    );
  }
}
