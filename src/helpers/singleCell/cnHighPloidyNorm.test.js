import {
  CN_DISCRETE_MAX,
  CN_PALETTE_PRESETS,
  CN_STATE_MAX,
  HIGH_CN_TICKS,
  cnColorer,
  cnHexScale,
  hexToRgb,
  highCnFraction,
  highCnHex,
  highCnRampName,
  hmNormOf,
  packRGBA,
  ploidyLog2,
  ploidyNormColorer,
  ploidyNormHex,
  rowPloidy,
  setCnHighRamp,
} from "./matrix";
import { SITE_URL_PARAMS, parseSiteState, serializeSiteState } from "./snvAnnot";

// these suites cover the opted-in scale (datasets.json scDefaults.cnHighRamp)
beforeAll(() => setCnHighRamp(true));
afterAll(() => setCnHighRamp(false));

// relative luminance, for the monotone-lightness (colour-blind safety) checks
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe("CN colour scale: discrete 0..10, continuous log ramp 11..500 (brief 63)", () => {
  const pgv = { ...CN_PALETTE_PRESETS.pgv, preset: "pgv" };
  it("keeps the palette's discrete colours for CN 0..10", () => {
    const s = cnHexScale(pgv);
    for (let k = 0; k <= CN_DISCRETE_MAX; k += 1) expect(s[k]).toBe(CN_PALETTE_PRESETS.pgv.total[k]);
  });
  it("starts the ramp at 11: 10 and 11 differ, 11 is the ramp start, not the old 11+ black", () => {
    const s = cnHexScale(pgv);
    expect(s[11]).toBe(highCnHex(11));
    expect(s[11]).toBe("#440154");
    expect(s[11]).not.toBe(s[10]);
    expect(s[11]).not.toBe(CN_PALETTE_PRESETS.pgv.total[11]);
  });
  it("is continuous: 11, 15, 20, 30, 50, 100, 200, 500 all differ and 500 is the cap", () => {
    const c = cnColorer(pgv);
    const vals = [11, 15, 20, 30, 50, 100, 200, 500].map(c);
    expect(new Set(vals).size).toBe(vals.length);
    expect(c(500)).toBe(c(900));
    expect(c(500)).toBe(packRGBA(hexToRgb("#FDE725")));
    expect(cnHexScale(pgv)).toHaveLength(CN_STATE_MAX + 1);
  });
  it("is log scaled: 11 -> 0, 500 -> 1, the ticks spread over the ramp", () => {
    expect(highCnFraction(11)).toBe(0);
    expect(highCnFraction(500)).toBe(1);
    expect(highCnFraction(5)).toBe(0);
    expect(highCnFraction(1e4)).toBe(1);
    const f = HIGH_CN_TICKS.map(highCnFraction);
    for (let k = 1; k < f.length; k += 1) expect(f[k] - f[k - 1]).toBeGreaterThan(0.1);
    // 11..30 and 30..200 both get a sizeable part of the ramp
    expect(highCnFraction(30)).toBeGreaterThan(0.2);
    expect(highCnFraction(200) - highCnFraction(30)).toBeGreaterThan(0.4);
  });
  it("ramp lightness rises monotonically (colour-blind safe ordering)", () => {
    ["viridis", "magma"].forEach((ramp) => {
      let prev = -1;
      [11, 15, 20, 30, 50, 75, 100, 150, 200, 300, 500].forEach((cn) => {
        const l = lum(highCnHex(cn, ramp));
        expect(l).toBeGreaterThan(prev);
        prev = l;
      });
    });
  });
  it("applies to the deck (amplicon) palette: 0..10 deck colours, 11+ the ramp", () => {
    const deck = { preset: "deck" };
    const s = cnHexScale(deck);
    expect(s[10]).toBe(CN_PALETTE_PRESETS.deck.total[10]);
    expect(s[11]).toBe(highCnHex(11));
    expect(s[300]).toBe(highCnHex(300));
    expect(cnColorer(deck)(300)).not.toBe(cnColorer(deck)(150));
  });
  it("viridis preset gets the magma ramp so 11+ never repeats its 0..10 colours", () => {
    expect(highCnRampName("viridis")).toBe("magma");
    expect(highCnRampName("pgv")).toBe("viridis");
    expect(cnHexScale({ preset: "viridis" })[11]).toBe(highCnHex(11, "magma"));
  });
  it("a palette saved before the ramp (custom 11+ colour, old 0..100 deck) gets the ramp", () => {
    const saved = { preset: "pgv", total: [...CN_PALETTE_PRESETS.pgv.total.slice(0, 11), "#123456"] };
    expect(cnHexScale(saved)[11]).toBe(highCnHex(11));
    expect(cnHexScale(saved)[40]).toBe(highCnHex(40));
    const oldDeck = { preset: "deck", total: Array.from({ length: 101 }, () => "#123456") };
    expect(cnHexScale(oldDeck)[50]).toBe(highCnHex(50));
  });
  it("floors fractional CN and keeps missing grey", () => {
    const c = cnColorer(pgv);
    expect(c(10.9)).toBe(c(10));
    expect(c(11.2)).toBe(c(11));
    expect(c(NaN)).toBe(packRGBA(hexToRgb(CN_PALETTE_PRESETS.pgv.missing)));
  });
});

describe("ploidy-normalized CN: log2(CN / ploidy) (brief 63)", () => {
  it("computes log2(CN / psi); major / minor against psi / 2", () => {
    expect(ploidyLog2(4, 2)).toBeCloseTo(1);
    expect(ploidyLog2(3, 3)).toBe(0);
    expect(ploidyLog2(1, 4)).toBeCloseTo(-2);
    expect(ploidyLog2(2, 4, "major")).toBe(0);
    expect(ploidyLog2(0, 2)).toBe(-Infinity);
    expect(Number.isNaN(ploidyLog2(NaN, 2))).toBe(true);
    expect(ploidyLog2(4, null)).toBeNull();
    expect(ploidyLog2(4, 0)).toBeNull();
  });
  it("reads a row's ploidy only when finite and positive", () => {
    expect(rowPloidy({ ploidy: 2.31 })).toBe(2.31);
    expect(rowPloidy({ ploidy: "3.1" })).toBe(3.1);
    expect(rowPloidy({ ploidy: "n/a" })).toBeNull();
    expect(rowPloidy({ ploidy: null })).toBeNull();
    expect(rowPloidy({})).toBeNull();
    expect(rowPloidy({ ploidy: 0 })).toBeNull();
  });
  it("diverging scale: white at the row's ploidy, blue below, red above, clamped", () => {
    expect(ploidyNormHex(0)).toBe("#F7F7F7");
    expect(ploidyNormHex(-2)).toBe("#053061");
    expect(ploidyNormHex(-Infinity)).toBe("#053061");
    expect(ploidyNormHex(8)).toBe("#000000");
    expect(ploidyNormHex(20)).toBe("#000000");
    const [r, , b] = hexToRgb(ploidyNormHex(1));
    expect(r).toBeGreaterThan(b);
    const [r2, , b2] = hexToRgb(ploidyNormHex(-1));
    expect(b2).toBeGreaterThan(r2);
    expect(ploidyNormHex(NaN)).toBeNull();
  });
  it("lightness falls monotonically away from the ploidy on both sides", () => {
    let prev = lum(ploidyNormHex(0));
    [0.5, 1, 1.585, 2, 3, 4, 5, 6, 8].forEach((v) => {
      const l = lum(ploidyNormHex(v));
      expect(l).toBeLessThan(prev);
      prev = l;
    });
    prev = lum(ploidyNormHex(0));
    [-0.3, -0.7, -1, -1.5, -2].forEach((v) => {
      const l = lum(ploidyNormHex(v));
      expect(l).toBeLessThan(prev);
      prev = l;
    });
  });
  it("the colourer normalizes per row and falls back to raw CN without a ploidy", () => {
    const raw = cnColorer({ preset: "pgv" });
    const missing = raw(NaN);
    const c = ploidyNormColorer(raw, missing);
    // CN 4 in a diploid row = CN 6 in a triploid row = CN 8 in a tetraploid row (2x psi)
    expect(c(4, 2)).toBe(c(6, 3));
    expect(c(4, 2)).toBe(c(8, 4));
    expect(c(4, 2)).not.toBe(c(4, 4));
    expect(c(3, 3)).toBe(packRGBA(hexToRgb("#F7F7F7")));
    expect(c(2, 2)).toBe(c(4, 4));
    expect(c(40, null)).toBe(raw(40));
    expect(c(NaN, 2)).toBe(missing);
    expect(c(0, 2)).toBe(packRGBA(hexToRgb("#053061")));
    expect(c(1000, 2)).toBe(c(600, 2));
  });
  it("dark plots: the neutral is dark grey", () => {
    expect(ploidyNormHex(0, true)).toBe("#3A3A3A");
  });
});

describe("hmnorm URL state (brief 63)", () => {
  it("round-trips hmnorm=ploidy and ignores other values", () => {
    expect(SITE_URL_PARAMS).toContain("hmnorm");
    expect(serializeSiteState({ hmNorm: "ploidy" }).hmnorm).toBe("ploidy");
    expect(serializeSiteState({ hmNorm: null }).hmnorm).toBeUndefined();
    expect(serializeSiteState({}).hmnorm).toBeUndefined();
    expect(parseSiteState("?hmnorm=ploidy").hmNorm).toBe("ploidy");
    expect(parseSiteState("?hmnorm=bogus").hmNorm).toBeUndefined();
    expect(parseSiteState("?tbview=heatmap&hmnorm=ploidy").hmNorm).toBe("ploidy");
  });
  it("hmNormOf accepts only known modes", () => {
    expect(hmNormOf("ploidy")).toBe("ploidy");
    expect(hmNormOf("x")).toBeNull();
    expect(hmNormOf(null)).toBeNull();
  });
});
