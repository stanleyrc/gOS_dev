import React from "react";
import { useTranslation } from "react-i18next";
import { Space, Typography } from "antd";
import {
  countTicks,
  expressionRGB,
  junctionColor,
  CN_DISCRETE_MAX,
  LONG_PALETTE_TICKS,
  cnHighRamp,
  HIGH_CN_TICKS,
  PLOIDY_LOG2_MAX,
  PLOIDY_LOG2_MIN,
  PLOIDY_NORM_TICKS,
  highCnFraction,
  highCnGradientCss,
  normalizePalette,
  ploidyNormGradientCss,
  snvMissingColor,
  snvNaMode,
  ALT_BINS,
  GT_MATRIX,
  depthColor,
  vafRGB,
} from "../../helpers/singleCell/matrix";
import { HET_HOM_COLORS, PL_NO_EVIDENCE, plHomRGB, plMarkNoReadOn, plRGB } from "../../helpers/singleCell/snvBinning";

const { Text } = Typography;

const Swatch = ({ color, label }) => (
  <span className="sc-legend-item">
    <span className="sc-legend-swatch" style={{ background: color }} />
    <Text type="secondary">{label}</Text>
  </span>
);

/** A continuous colour bar with ticks: ticks = [{ f (0..1), label }]. */
export const GradientBar = ({ background, ticks, width = 200, testId }) => (
  <span className="sc-legend-item" data-testid={testId} style={{ display: "inline-block", position: "relative", width, height: 24, verticalAlign: "middle", margin: "0 12px" }}>
    <span style={{ position: "absolute", left: 0, right: 0, top: 0, height: 10, background, outline: "1px solid #ccc" }} />
    {ticks.map((k) => (
      <span key={k.label} style={{ position: "absolute", left: `${100 * k.f}%`, top: 10, transform: "translateX(-50%)", fontSize: 10, lineHeight: "12px", whiteSpace: "nowrap" }}>
        <span style={{ display: "block", margin: "0 auto", width: 1, height: 3, background: "#888" }} />
        <Text type="secondary" style={{ fontSize: 10 }}>{k.label}</Text>
      </span>
    ))}
  </span>
);

const grey = (v) => `rgb(${vafRGB(v).join(",")})`;

export default function HeatmapLegend({
  type,
  cnMode = "total",
  palette = null,
  snvMetric = null,
  snvPl = false,
  snvHom = false,
  snvMax = 1,
  maxJunctionCn = 1,
  cloneColors = {},
  showClones = true,
  expression = null,
  drivers = null,
  hmNorm = null,
  nRawRows = 0,
  darkPlots = false,
}) {
  const { t } = useTranslation("common");
  const groups = [];
  if (type === "cn" && hmNorm === "ploidy") {
    // ploidy-normalized: one diverging bar, 0 = each row's ploidy
    const span = PLOIDY_LOG2_MAX - PLOIDY_LOG2_MIN;
    const p = normalizePalette(palette, palette?.preset);
    groups.push({
      key: "cn-norm",
      title: `log2(CN / ${cnMode === "total" ? "ψ" : "ψ/2"}) (${t(`components.single-cell.cn-mode.${cnMode}`)}, ψ = row ploidy)`,
      bar: { background: ploidyNormGradientCss(darkPlots), ticks: PLOIDY_NORM_TICKS.map((k) => ({ f: (k.v - PLOIDY_LOG2_MIN) / span, label: k.label })), width: 380, testId: "cn-norm-legend" },
      items: [],
      after: [{ color: p.missing, label: t("components.single-cell.legend.missing") }],
      note: `white = the row's ploidy, blue = below (CN 0 darkest), red = above, darkening to black at 256x ψ${nRawRows ? `; ${nRawRows} row${nRawRows === 1 ? "" : "s"} without a ploidy drawn in raw CN, marked magenta in the first strip` : ""}`,
    });
  } else if (type === "cn" && !cnHighRamp()) {
    // live scale (datasets without scDefaults.cnHighRamp): one swatch per state, the last one N+
    const p = normalizePalette(palette, palette?.preset);
    const colors = cnMode === "total" ? p.total : p.allelic;
    // long per-state palettes (deck: 0..100) show a few ticks instead of every state
    const states = colors.length > 16 ? LONG_PALETTE_TICKS.filter((k) => k < colors.length) : colors.map((c, k) => k);
    groups.push({
      key: "cn",
      title: `${t("components.single-cell.legend.cn")} (${t(`components.single-cell.cn-mode.${cnMode}`)})`,
      items: [
        ...states.map((k) => ({ color: colors[k], label: k === colors.length - 1 ? `${k}+` : `${k}` })),
        { color: p.missing, label: t("components.single-cell.legend.missing") },
      ],
    });
  } else if (type === "cn") {
    const p = normalizePalette(palette, palette?.preset);
    const colors = cnMode === "total" ? p.total : p.allelic;
    // discrete states 0..10, then the continuous log-scaled ramp 11..500 (brief 63)
    const states = colors.map((c, k) => k).filter((k) => k <= CN_DISCRETE_MAX);
    groups.push({
      key: "cn",
      title: `${t("components.single-cell.legend.cn")} (${t(`components.single-cell.cn-mode.${cnMode}`)})`,
      items: states.map((k) => ({ color: colors[k], label: `${k}` })),
      bar: { background: highCnGradientCss(palette?.preset), ticks: HIGH_CN_TICKS.map((v) => ({ f: highCnFraction(v), label: v === HIGH_CN_TICKS[HIGH_CN_TICKS.length - 1] ? `${v}+` : `${v}` })), width: 200, testId: "cn-high-legend" },
      after: [{ color: p.missing, label: t("components.single-cell.legend.missing") }],
      note: "11+ continuous, log scale",
    });
  } else if (type === "junctions") {
    const top = Math.max(1, Math.ceil(maxJunctionCn || 1));
    const steps = [...new Set([0, 1, Math.ceil(top / 2), top])].filter((v) => v <= top);
    groups.push({
      key: "junctions",
      title: t("components.single-cell.legend.junctions"),
      items: steps.map((v) => ({ color: junctionColor(v, top), label: `${v}` })),
    });
  }
  if (type === "drivers" && drivers) {
    const c = drivers.colors;
    const has = (cls) => drivers.entries.some((d) => d.cls === cls);
    if (has("snv")) {
      groups.push({
        key: "d-snv",
        title: "SNV / indel",
        items: [
          ...(drivers.snvView === "vaf" && drivers.vafColumns
            ? [0, 0.25, 0.5, 0.75, 1].map((v) => ({ color: grey(v), label: `VAF ${v}` }))
            : [{ color: c.mutant, label: "mutant" }, { color: c.wildtype, label: "wild type" }]),
          { color: c.noCoverage, label: t("components.single-cell.side.no-reads") },
          ...(drivers.snvView === "vaf" && drivers.vafColumns && drivers.entries.some((d) => d.cls === "snv" && (d.rescued || d.snvColumn == null)) ? [{ color: c.mutant, label: "call (rows without per-cell counts: mutant)" }, { color: c.wildtype, label: "call: no alt read / wild type" }] : []),
          ...(drivers.entries.some((d) => d.cls === "snv" && d.twoHit) ? [{ color: c.loss, label: "loss only (TSG second hit)" }, { color: c.bothHit, label: "SNV + loss (biallelic)" }] : []),
        ],
      });
    }
    if (has("amp") || has("homdel")) {
      const p = normalizePalette(drivers.palette, drivers.palette?.preset);
      groups.push({
        key: "d-cn",
        title: "Amp / del: copy number",
        items: [0, 1, 2, 3, 4, 6, 8].filter((k) => k < p.total.length).map((k) => ({ color: p.total[k], label: k === p.total.length - 1 ? `${k}+` : `${k}` })),
      });
    }
    if (has("fusion")) {
      groups.push({
        key: "d-fusion",
        title: "SV fusion",
        items: [
          { color: c.dna, label: "DNA" },
          { color: c.rna, label: "RNA only" },
          { color: c.both, label: "DNA + RNA" },
        ],
      });
    }
    if (has("complex")) groups.push({ key: "d-complex", title: "Complex event", items: [{ color: c.complex, label: "carrier (ecDNA / TIC / BFB, gGnome event classifier)" }] });
  }
  if (snvMetric) {
    const rgb = (c) => `rgb(${c.join(",")})`;
    const naMode = snvNaMode();
    let items;
    let note = t("components.single-cell.legend.binned");
    if (snvMetric === "vaf") items = [0, 0.25, 0.5, 0.75, 1].map((v) => ({ color: grey(v), label: v === 0 && naMode === "white" ? "0 (ref reads only)" : v === 0.5 ? "0.5 (het)" : v === 1 ? "1 (hom ALT, black)" : `${v}` }));
    if (snvMetric === "vaf") note = "VAF white (0) to black (1), linear: a het near 0.5 is mid-grey, hom ALT is black; zoomed out a pixel is the mean VAF of its sites";
    else if (snvMetric === "gt" && snvPl) {
      items = [0, 0.25, 0.5, 0.75, 1].map((v) => ({ color: `rgb(${plRGB(v).join(",")})`, label: v === 0 ? "0 (confident REF, 0 ALT reads or no reads: white)" : v === 1 ? "1 (confident ALT, black)" : `${v}` }));
      if (snvHom) {
        const hue = (v) => `rgb(${plHomRGB(v, 0.5).join(",")})`;
        items = [
          { color: HET_HOM_COLORS.het, label: "heterozygous ALT (PL 0/1)" },
          { color: HET_HOM_COLORS.hom, label: "homozygous ALT (PL 1/1)" },
          { color: hue(0.5), label: "colour fades to white as P(ALT) falls" },
          items[0],
        ];
      }
      note = (snvHom ? "Hue = het (orange) vs hom-ALT (purple) from the PLs, lightness = P(ALT); a muddy mix means het and hom are not separable. The PLs assume two copies, so het vs hom is unreliable at amplified or aneuploid sites (e.g. EGFR amplicons). " : "No het/hom split in this matrix (greyscale only). ") + "P(ALT) from the genotype likelihoods (PL), drawn no darker than the read support allows (cap 2 a^2 / depth for a ALT reads: a lone ALT read fades with REF depth); mid grey = uncertain. White = REF, covered with 0 ALT reads, or no reads (\"Mark no-read sites\" tints the no-read ones pale blue). Same shading at every zoom; zoomed out a pixel is the mean P(ALT) of its sites that have read evidence";
    } else if (snvMetric === "gt") {
      items = [
        { color: GT_MATRIX.alt, label: "alt call" },
        { color: GT_MATRIX.ref, label: "ref call (white)" },
      ];
      note = "same colours at every zoom; zoomed out a pixel shades white to red by the fraction of its called sites that are alt";
    } else if (snvMetric === "alt") {
      items = ALT_BINS.map((b) => ({ color: b.color, label: b.label }));
      note = `zoomed in: ALT reads per cell in bins; zoomed out: grey = fraction of sites in the pixel with alt reads`;
    } else {
      const top = Math.max(1, Math.round(snvMax || 1));
      items = countTicks(top).map((v) => ({ color: rgb(depthColor(v, top)), label: v === top ? `${v}+` : `${v}` }));
      note = `zoomed in: read depth, log scale clipped at the 99th percentile; zoomed out: grey = fraction of sites with alt reads`;
    }
    groups.push({
      key: "snv",
      title: t(`components.single-cell.metric.${snvMetric}`),
      items: [...items, ...(snvMetric === "gt" && snvPl ? (plMarkNoReadOn() ? [{ color: PL_NO_EVIDENCE.light, label: "no reads (marked): pale blue" }] : []) : snvMetric === "gt" ? [{ color: GT_MATRIX.nocall, label: "no call = grey (this matrix has no PL confidence: hard calls only)" }] : [{ color: snvMissingColor(), label: naMode === "white" ? "no reads = blue" : `${t("components.single-cell.side.no-reads")} (missing, grey)` }])],
      note,
    });
  }
  const clones = Object.keys(cloneColors);
  const rgb = (v) => {
    const c = expressionRGB(v, expression?.max);
    return c ? `rgb(${c.join(",")})` : "#fff";
  };
  return (
    <Space wrap size={[16, 4]} className="sc-legend">
      {groups.map((g) => (
        <Space key={g.key} size={4} wrap>
          <Text strong type="secondary">
            {g.title}
          </Text>
          {g.items.map((d) => (
            <Swatch key={d.label} {...d} />
          ))}
          {g.bar && <GradientBar {...g.bar} />}
          {(g.after || []).map((d) => (
            <Swatch key={d.label} {...d} />
          ))}
          {g.note && (
            <Text type="secondary" className="sc-hint">
              · {g.note}
            </Text>
          )}
        </Space>
      ))}
      {expression && (
        <Space size={4} wrap>
          <Text strong type="secondary">
            {t("components.single-cell.legend.expression", { gene: expression.gene })}
          </Text>
          <Swatch color={rgb(0)} label="0" />
          <Swatch color={rgb(expression.max / 2)} label={(expression.max / 2).toFixed(1)} />
          <Swatch color={rgb(expression.max)} label={expression.max.toFixed(1)} />
          <Swatch color="#fff" label={t("components.single-cell.tooltip.no-rna")} />
        </Space>
      )}
      {showClones && clones.length > 0 && (
        <Space size={4} wrap>
          <Text strong type="secondary">
            {t("components.single-cell.legend.clones")}
          </Text>
          {clones.map((clone) => (
            <Swatch key={clone} color={cloneColors[clone]} label={clone} />
          ))}
        </Space>
      )}
    </Space>
  );
}
