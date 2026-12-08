import { extraBamTrack, readsProtoFlags } from "./devFlag";

describe("readsProtoFlags", () => {
  it("is off by default and ignores the other params", () => {
    expect(readsProtoFlags("?readsat=chr1:5&readscells=a").on).toBe(false);
    expect(readsProtoFlags("").on).toBe(false);
  });
  it("parses site, cells and an extra BAM", () => {
    const f = readsProtoFlags("?readsproto=1&readsat=chr5:110,129,192&readscells=c1,%20c2&readsbam=protodata/x.bam&readsbamname=Bulk");
    expect(f).toEqual({ on: true, at: { chromosome: "5", position: 110129192 }, cells: ["c1", "c2"], bam: { url: "protodata/x.bam", name: "Bulk" } });
    expect(extraBamTrack(f.bam)).toMatchObject({ url: "protodata/x.bam", indexURL: "protodata/x.bam.bai", type: "alignment" });
  });
  it("rejects malformed sites and non-BAM URLs", () => {
    const f = readsProtoFlags("?readsproto=1&readsat=foo&readsbam=javascript:alert(1)");
    expect(f.at).toBeNull();
    expect(f.bam).toBeNull();
    expect(extraBamTrack(null)).toBeNull();
  });
});
