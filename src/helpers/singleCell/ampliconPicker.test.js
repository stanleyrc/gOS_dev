import { ampliconOptions, optionDomains, segmentsText } from "./ampliconPicker";

const chromoBins = { 2: { startPlace: 1, endPlace: 242e6 }, 7: { startPlace: 242e6 + 1, endPlace: 242e6 + 159e6 } };

describe("ampliconPicker", () => {
  it("labels segments", () => {
    expect(segmentsText([{ chr: "chr7", start: 54.6e6, end: 55e6 }, { chr: "7", start: 55.2e6, end: 55.8e6 }])).toBe("chr7 54.6–55.8 Mb");
    expect(segmentsText([{ chr: "2", start: 15.8e6, end: 16.7e6 }, { chr: "7", start: 54.6e6, end: 55.8e6 }])).toBe("chr2 15.8–16.7 Mb + chr7 54.6–55.8 Mb");
  });
  it("reads the catalog", () => {
    const o = ampliconOptions({ amplicons: [{ id: "a", label: "ecEGFR", segments: [{ chr: "7", start: 54.6e6, end: 55.8e6 }] }, { id: "b", label: "none", segments: [] }] }, null);
    expect(o).toHaveLength(1);
    expect(o[0].label).toBe("ecEGFR (chr7 54.6–55.8 Mb)");
  });
  it("falls back to walk families", () => {
    const o = ampliconOptions(null, [
      { id: 1, amp_id: "x", coordinates: "7:54646063-55022958;7:55155083-55330322", genes: "EGFR" },
      { id: 2, amp_id: "x", coordinates: "7:55357974-55840220", genes: "EGFR" },
      { id: 3, amp_id: "y", coordinates: "2:15789536-16653541", genes: ["MYCN"] },
    ]);
    expect(o.map((x) => x.label)).toEqual(["EGFR (chr7 54.6–55.8 Mb)", "MYCN (chr2 15.8–16.7 Mb)"]);
  });
  it("makes one domain per locus", () => {
    const d = optionDomains({ segments: [{ chr: "2", start: 15.8e6, end: 16.7e6 }, { chr: "7", start: 54.6e6, end: 55.8e6 }] }, chromoBins);
    expect(d).toHaveLength(2);
    expect(d[0][0]).toBeLessThan(15.8e6);
    expect(d[1][0]).toBeGreaterThan(242e6);
  });
});
