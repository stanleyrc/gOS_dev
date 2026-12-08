import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Select, Space, Tag, Tooltip, Typography } from "antd";
import singleCellActions from "../../redux/singleCell/actions";
import settingsActions from "../../redux/settings/actions";
import { domainAround, genePrefixMatch, geneSelectOptions, pinnedGeneMids, placeInDomains, placeToLocus } from "../../helpers/singleCell/pinGenes";

const { Text } = Typography;
const MAX_TAGS = 3;

/* Gene-pin picker. State is layout.pinnedGenes in the SingleCell store, so every
   instance (heatmap toolbar, cell-tracks toggle row, pseudobulk panels) shows the same pins.
   Brief 107: the pinned genes are always listed as chips (antd's responsive tag count collapsed them all to "+ N ..."
   in these content-sized selects), and a pinned gene outside the current view is marked (dashed chip, "off view"
   tooltip with its locus); clicking it moves the view to +/- 1 Mb around the gene, since no line can be drawn for it. */
export default function PinGenesControl({ maxWidth = 340 }) {
  const { t } = useTranslation("common");
  const dispatch = useDispatch();
  const pinned = useSelector((state) => state.SingleCell.layout.pinnedGenes);
  const { optionsList, genesStartPoint, genesEndPoint } = useSelector((state) => state.Genes);
  const { domains, chromoBins } = useSelector((state) => state.Settings);
  const options = React.useMemo(() => geneSelectOptions(optionsList), [optionsList]);
  const where = React.useMemo(() => {
    const out = new Map();
    pinnedGeneMids(pinned, optionsList, genesStartPoint, genesEndPoint).forEach(({ gene, mid }) =>
      out.set(gene, { mid, inView: placeInDomains(mid, domains), locus: placeToLocus(mid, chromoBins) })
    );
    return out;
  }, [pinned, optionsList, genesStartPoint, genesEndPoint, domains, chromoBins]);
  const offView = (pinned || []).filter((g) => where.get(g) && !where.get(g).inView);

  const tagRender = ({ value, closable, onClose }) => {
    const w = where.get(value);
    const off = w && !w.inView;
    const go = () => {
      const d = w && domainAround(w.mid, chromoBins);
      if (d) dispatch(settingsActions.updateDomains([d]));
    };
    const tip = !w ? value : off ? `${value} (${w.locus}) is outside the current view, so no line is drawn; click to go there` : `${value} (${w.locus})`;
    return (
      <Tooltip title={tip}>
        <Tag
          closable={closable}
          onClose={onClose}
          data-pin-gene={value}
          data-pin-offscreen={off ? w.locus : undefined}
          style={{ marginInlineEnd: 3, cursor: off ? "pointer" : "default", ...(off ? { borderStyle: "dashed", color: "#8c8c8c" } : {}) }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            if (!off) return;
            e.stopPropagation();
            go();
          }}
        >
          {value}
        </Tag>
      </Tooltip>
    );
  };

  return (
    <Space size={4} data-pin-genes-control>
      <Text type="secondary">{t("components.single-cell.toolbar.pin")}</Text>
      <Select
        size="small"
        mode="multiple"
        allowClear
        showSearch
        maxTagCount={MAX_TAGS}
        maxTagPlaceholder={(omitted) => (
          <Tooltip title={omitted.map((o) => o.value).join(", ")}>
            <span data-pin-more={omitted.length}>+{omitted.length}</span>
          </Tooltip>
        )}
        tagRender={tagRender}
        style={{ minWidth: 150, maxWidth }}
        placeholder={t("components.single-cell.toolbar.pin-placeholder")}
        value={pinned || []}
        onChange={(value) => dispatch(singleCellActions.updateLayout({ pinnedGenes: value }))}
        options={options}
        filterOption={genePrefixMatch}
      />
      {offView.length > 0 && (
        <Tooltip title={`${offView.map((g) => `${g} (${where.get(g).locus})`).join(", ")}: outside the current view; click a dashed gene to go there`}>
          <Text type="secondary" style={{ fontSize: 11 }} data-pin-offview-count={offView.length}>
            {offView.length} off view
          </Text>
        </Tooltip>
      )}
    </Space>
  );
}
