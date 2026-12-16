import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Checkbox, InputNumber, Segmented, Select, Space, Switch, Tooltip, Typography } from "antd";
import PinGenesControl from "./pinGenesControl";
import singleCellActions, { SC_TRACKS } from "../../redux/singleCell/actions";
import { HET_MODES } from "../../helpers/singleCell/hetTracks";
import { ALLELIC_MODE_LABELS } from "../../helpers/singleCell/unitTrackFiles";
import { Y_MODES, Y_MODE_LABELS } from "../../helpers/singleCell/trackScale";

const { Text } = Typography;

/**
 * The track options row of a track panel (brief 102): the track checkboxes (Total CN, Coverage, Allelic CN, Het SNPs,
 * SNVs), Pin genes, Keep gene track when scrolling, the y-axis mode, and the het-SNP mode. Shared by the cell tracks
 * panel and every pseudobulk graph panel, so both behave the same.
 *
 * `unavailable` maps a track to the reason it cannot be shown (the checkbox is then disabled, with a tooltip
 * "not available (<reason>)"); `hetModes` limits the het-SNP modes (default: both); `leading` / `trailing` are extra
 * controls (the pseudobulk's Cell tracks switch, coverage resolution note).
 */
export default function TrackOptionsBar({
  title = null,
  tracks = SC_TRACKS,
  visibleTracks,
  onTracks,
  unavailable = {},
  showPin = true,
  showKeepGenes = true,
  yAx,
  onYAx,
  aboveTotal = 0,
  hetMode = "snps",
  onHetMode = null,
  hetModes = HET_MODES,
  allelicMode = "bb",
  onAllelicMode = null,
  allelicModes = ["bb"],
  allelicModeLabels = {},
  leading = null,
  trailing = null,
  pinMaxWidth = 260,
}) {
  const { t } = useTranslation("common");
  const dispatch = useDispatch();
  const keepGeneTrack = useSelector((state) => Boolean(state.SingleCell.layout.keepGeneTrack));
  const label = (track) => t(`components.single-cell.tracks.${track}`);
  const options = tracks.map((track) => {
    const reason = unavailable[track];
    if (!reason) return { value: track, label: <span data-track-option={track}>{label(track)}</span> };
    const tip = `not available (${reason})`;
    return {
      value: track,
      disabled: true,
      label: (
        <Tooltip title={tip}>
          <span data-track-option={track} data-track-unavailable={reason} title={tip}>
            {label(track)}
          </span>
        </Tooltip>
      ),
    };
  });
  return (
    <div className="sc-cell-tracks-header" data-track-options>
      {title}
      {leading}
      <Checkbox.Group value={visibleTracks.filter((track) => !unavailable[track])} onChange={onTracks} options={options} />
      {showPin && <PinGenesControl maxWidth={pinMaxWidth} />}
      {showKeepGenes && (
        <Space size={6} data-keep-genetrack-control>
          <Switch size="small" checked={keepGeneTrack} onChange={(next) => dispatch(singleCellActions.updateLayout({ keepGeneTrack: next }))} />
          <Text>{t("components.single-cell.toggles.keep-genes")}</Text>
        </Space>
      )}
      {yAx && onYAx && (
        <Space size={4} className="sc-yaxis-control" data-yaxis-control>
          <Text type="secondary">y-axis</Text>
          <Select
            size="small"
            style={{ width: 150 }}
            value={yAx.mode}
            onChange={(mode) => onYAx({ mode, custom: mode === "custom" ? yAx.custom || 10 : null })}
            options={Y_MODES.map((m) => ({ value: m, label: Y_MODE_LABELS[m] }))}
          />
          {yAx.mode === "custom" && <InputNumber size="small" min={1} style={{ width: 70 }} value={yAx.custom} onChange={(v) => v > 0 && onYAx({ mode: "custom", custom: v })} aria-label="custom y maximum" />}
          {yAx.mode === "window" && <Text type="secondary" data-yaxis-note>y per window</Text>}
          {yAx.mode === "track" && <Text type="secondary" data-yaxis-note>y per track</Text>}
          {aboveTotal > 0 && <Text type="warning" data-yaxis-above>{`${aboveTotal} bins above ${yAx.custom} (drawn clamped / off the top)`}</Text>}
        </Space>
      )}
      {onAllelicMode && visibleTracks.includes("allelic") && !unavailable.allelic && allelicModes.length > 1 && (
        <Space size={4} data-allelic-mode-control>
          <Text type="secondary">allelic CN</Text>
          <Segmented
            size="small"
            className="sc-allelic-mode"
            value={allelicMode}
            onChange={onAllelicMode}
            options={allelicModes.map((mode) => {
              // brief 151: a version's label can come from its own file (allelicModeLabel); the fixed labels otherwise
              const meta = allelicModeLabels[mode] || {};
              const text = meta.label || ALLELIC_MODE_LABELS[mode] || mode;
              const span = (
                <span data-allelic-mode={mode} data-allelic-mode-label={text}>
                  {text}
                </span>
              );
              return { value: mode, label: meta.title ? <Tooltip title={meta.title}>{span}</Tooltip> : span };
            })}
          />
        </Space>
      )}
      {onHetMode && visibleTracks.includes("hetsnps") && !unavailable.hetsnps && hetModes.length > 1 && (
        <Segmented
          size="small"
          className="sc-het-mode"
          value={hetMode}
          onChange={onHetMode}
          options={hetModes.map((mode) => ({ value: mode, label: t(`components.single-cell.tracks.het-mode-${mode}`) }))}
        />
      )}
      {trailing}
    </div>
  );
}
