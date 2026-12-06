import { CN_PALETTE_PRESETS, CN_STATE_MAX, LONG_PALETTE_TICKS, cnColorer, normalizePalette } from "./matrix";

describe("copy-number cap (deck palette 0..500)", () => {
  it("has one colour per state up to 500", () => {
    expect(CN_STATE_MAX).toBe(500);
    expect(CN_PALETTE_PRESETS.deck.total).toHaveLength(501);
    expect(LONG_PALETTE_TICKS).toContain(500);
  });
  it("keeps 150, 300 and 500 distinct instead of folding them at 100", () => {
    const p = normalizePalette({ preset: "deck" }, "deck");
    const c = cnColorer({ ...p, preset: "deck" });
    expect(c(150)).not.toBe(c(100));
    expect(c(300)).not.toBe(c(150));
    expect(c(500)).not.toBe(c(300));
    expect(c(900)).toBe(c(500));
    expect(p.total[500]).toBe("#000000");
  });
  it("replaces a stored 0..100 deck palette with the 0..500 preset", () => {
    const old = Array.from({ length: 101 }, () => "#123456");
    const p = normalizePalette({ preset: "deck", total: old }, "deck");
    expect(p.total).toHaveLength(501);
    expect(p.total[100]).toBe(CN_PALETTE_PRESETS.deck.total[100]);
  });
});
