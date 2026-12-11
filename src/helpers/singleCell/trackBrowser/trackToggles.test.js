import {
  EXTRA_KEYS, TRACK_KEYS, availability, availabilityLabel, defaultTracks, extraHeights, hetsPoints, readTracks, toggleDisabled, withoutJunctions, writeTracks,
} from "./trackToggles";
import { rowExtras, rowOffsets } from "./layout";

describe("track toggles (brief 37)", () => {
  it("lists the Cell-tracks toggles in order", () => {
    expect(TRACK_KEYS).toEqual(["graph", "cov", "allelic", "allelichb", "hets", "snv", "jx"]);
    expect(EXTRA_KEYS).toEqual(["allelic", "allelichb", "hets", "snv"]);
  });
  it("defaults: graph + junctions on, coverage as the report says", () => {
    expect(defaultTracks()).toEqual({ graph: true, cov: true, allelic: false, allelichb: false, hets: false, snv: false, jx: true });
    expect(defaultTracks({ coverage: false }).cov).toBe(false);
  });
  it("reads and writes ?tbtracks=", () => {
    const d = defaultTracks({ coverage: false });
    expect(readTracks("?x=1", d)).toEqual(d);
    expect(readTracks("?tbtracks=graph,cov,hets", d)).toEqual({ graph: true, cov: true, allelic: false, allelichb: false, hets: true, snv: false, jx: false });
    expect(readTracks("?tbtracks=none", d)).toEqual({ graph: false, cov: false, allelic: false, allelichb: false, hets: false, snv: false, jx: false });
    expect(writeTracks(d, d)).toBeNull();
    expect(writeTracks({ ...d, cov: true }, d)).toBe("graph,cov,jx");
    expect(writeTracks({ graph: false, cov: false, allelic: false, hets: false, snv: false, jx: false }, d)).toBe("none");
    const round = readTracks(`?tbtracks=${writeTracks({ ...d, allelic: true, jx: false }, d)}`, d);
    expect(round).toEqual({ ...d, allelic: true, jx: false });
  });
  it("counts which shown graphs have a track's file", () => {
    const status = new Map([["graph:a", "ok"], ["graph:b", "ok"], ["hets:a", "ok"], ["hets:b", "missing"], ["snv:a", "missing"], ["snv:b", "missing"]]);
    expect(availability(status, ["a", "b"], "hets")).toEqual({ have: 1, missing: 1, unknown: 0, of: 2 });
    expect(availability(status, ["a", "b"], "jx")).toEqual({ have: 2, missing: 0, unknown: 0, of: 2 });
    expect(availability((k, id) => (k === "cov" ? "ok" : undefined), ["a", "b"], "cov").have).toBe(2);
    const none = availability(status, ["a", "b"], "snv");
    expect(toggleDisabled(none)).toBe(true);
    expect(availabilityLabel(none)).toBe("not available (no file)");
    expect(availabilityLabel(availability(status, ["a", "b"], "hets"))).toBe("1/2");
    expect(availabilityLabel(availability(status, ["a", "b"], "allelic"))).toBe("checking");
    expect(toggleDisabled(availability(status, ["a", "b"], "allelic"))).toBe(false);
  });
  it("sizes the extra sub-rows and adds them to unit rows only", () => {
    const on = { graph: true, coverage: true, allelic: true, hets: true, snv: false };
    expect(extraHeights(on, 50)).toEqual([{ key: "allelic", h: 50 }, { key: "hets", h: 40 }]);
    expect(rowExtras({ kind: "clade" }, on, 50)).toEqual([]);
    const { items, total } = rowOffsets([{ kind: "cell", id: "a" }, { kind: "cell", id: "b" }], 50, {}, on, 3);
    expect(items[0].height).toBe(50 + 50 + 50 + 40);
    expect(items[1].top).toBe(193);
    expect(total).toBe(2 * 193);
    expect(rowOffsets([{ kind: "cell", id: "a" }], 50, {}, { graph: true, coverage: false }, 3).items[0].height).toBe(50);
  });
  it("drops ALT edges when junctions are off (cached per graph)", () => {
    const g = { intervals: [{ iid: 1 }], connections: [{ type: "REF" }, { type: "ALT" }] };
    const n = withoutJunctions(g);
    expect(n.connections).toEqual([{ type: "REF" }]);
    expect(withoutJunctions(g)).toBe(n);
    expect(g.connections).toHaveLength(2);
  });
  it("scales het SNP read counts to CN with the unit's slope", () => {
    const p = hetsPoints([1, 2], [100, 50], [255, 16711680], 0.01, 0);
    expect(p.inCn).toBe(true);
    expect(Array.from(p.y).map((v) => Math.round(v * 100) / 100)).toEqual([1, 0.5]);
    expect(hetsPoints([1], [7], null, null).inCn).toBe(false);
  });
});
