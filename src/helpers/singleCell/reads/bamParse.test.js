import pako from "pako";

const { deflateRaw } = pako;
import { chunksFor, decodeRange, decodeRecord, inflateBgzf, parseBai, parseBamHeader, readVirtualOffset, reg2bins, virtualToIndex } from "./bamParse";

// ---- synthetic BAM builders (no real data) ----
const le32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
const le16 = (v) => [v & 255, (v >> 8) & 255];
const OPS = "MIDNSHP=X";
const CODES = "=ACMGRSVTWYHKDBN";

function record({ refId = 0, pos, name = "r1", mapq = 60, flag = 0, cigar = [[10, "M"]], seq, tags = [] }) {
  const nameBytes = [...name].map((c) => c.charCodeAt(0)).concat(0);
  const cig = cigar.flatMap(([len, op]) => le32((len << 4) | OPS.indexOf(op)));
  const packed = [];
  for (let k = 0; k < seq.length; k += 2) packed.push((CODES.indexOf(seq[k]) << 4) | (k + 1 < seq.length ? CODES.indexOf(seq[k + 1]) : 0));
  const qual = [...seq].map(() => 30);
  const tagBytes = tags.flatMap(([k, t, v]) => [...k, t].map((c) => c.charCodeAt(0)).concat(t === "Z" ? [...v].map((c) => c.charCodeAt(0)).concat(0) : t === "C" ? [v] : le32(v)));
  const body = [
    ...le32(refId), ...le32(pos), nameBytes.length, mapq, ...le16(4680), ...le16(cigar.length), ...le16(flag), ...le32(seq.length),
    ...le32(-1), ...le32(-1), ...le32(0), ...nameBytes, ...cig, ...packed, ...qual, ...tagBytes,
  ];
  return [...le32(body.length), ...body];
}

function bgzfBlock(bytes) {
  const cdata = deflateRaw(new Uint8Array(bytes));
  const bsize = 18 + cdata.length + 8 - 1;
  return [31, 139, 8, 4, 0, 0, 0, 0, 0, 255, ...le16(6), 66, 67, ...le16(2), ...le16(bsize), ...cdata, 0, 0, 0, 0, ...le32(bytes.length)];
}

function header(refs) {
  const text = [..."@HD\tVN:1.6\tSO:coordinate\n"].map((c) => c.charCodeAt(0));
  return [66, 65, 77, 1, ...le32(text.length), ...text, ...le32(refs.length), ...refs.flatMap(([n, l]) => [...le32(n.length + 1), ...[...n].map((c) => c.charCodeAt(0)), 0, ...le32(l)])];
}

describe("bamParse", () => {
  const h = header([["chr1", 1000], ["chr2", 2000]]);
  const recs = [
    record({ pos: 10, name: "a", seq: "ACGTACGTAC", tags: [["RG", "Z", "cellA"]] }),
    record({ pos: 100, name: "b", flag: 16, cigar: [[3, "S"], [4, "M"], [2, "D"], [3, "M"]], seq: "TTTACGTACG", tags: [["NM", "C", 2]] }),
    record({ refId: 1, pos: 5, name: "c", seq: "GGGGGGGGGG" }),
  ];
  const file = new Uint8Array([...bgzfBlock(h), ...bgzfBlock(recs.flat())]);

  it("inflates BGZF blocks and maps virtual offsets", () => {
    const { data, blocks } = inflateBgzf(file, 0);
    expect(blocks).toHaveLength(2);
    expect(blocks[1].data).toBe(h.length);
    expect(virtualToIndex(blocks, { block: blocks[1].file, within: 3 })).toBe(h.length + 3);
    expect(data.length).toBe(h.length + recs.flat().length);
  });

  it("leaves out a trailing partial block", () => {
    const { blocks } = inflateBgzf(file.subarray(0, file.length - 5), 0);
    expect(blocks).toHaveLength(1);
  });

  it("parses the header with chr-insensitive reference lookup", () => {
    const { data } = inflateBgzf(file, 0);
    const hd = parseBamHeader(data);
    expect(hd.refs).toEqual([{ name: "chr1", length: 1000 }, { name: "chr2", length: 2000 }]);
    expect(hd.refIndex.get("2")).toBe(1);
    expect(hd.text).toContain("SO:coordinate");
    expect(parseBamHeader(data.subarray(0, 20))).toBeNull();
  });

  it("decodes records: CIGAR, sequence, strand, tags, reference end", () => {
    const { data } = inflateBgzf(file, 0);
    const a = decodeRecord(data, h.length).read;
    expect(a).toMatchObject({ name: "a", start: 10, end: 20, strand: "+", seq: "ACGTACGTAC", mapq: 60 });
    expect(a.tags.RG).toBe("cellA");
    const b = decodeRecord(data, h.length + recs[0].length).read;
    expect(b.strand).toBe("-");
    expect(b.end).toBe(100 + 4 + 2 + 3);
    expect(b.cigar.map((c) => `${c.len}${c.op}`).join("")).toBe("3S4M2D3M");
    expect(b.tags.NM).toBe(2);
    expect(decodeRecord(data, data.length - 3)).toBeNull();
  });

  it("decodes only reads overlapping the range", () => {
    const { data } = inflateBgzf(file, 0);
    expect(decodeRange(data, h.length, -1, 0, 0, 50).map((r) => r.name)).toEqual(["a"]);
    expect(decodeRange(data, h.length, -1, 0, 15, 105).map((r) => r.name)).toEqual(["a", "b"]);
    expect(decodeRange(data, h.length, -1, 1, 0, 100).map((r) => r.name)).toEqual(["c"]);
  });

  it("reg2bins matches the SAMv1 bins for a small interval", () => {
    expect(reg2bins(0, 100)).toEqual([0, 1, 9, 73, 585, 4681]);
    expect(reg2bins(16384, 16385)).toContain(4682);
  });

  it("reads a BAI and selects merged chunks past the linear index", () => {
    const vo = (block, within) => le32(((block % 65536) * 65536 + within) >>> 0).concat(le32(Math.floor(block / 65536)));
    const bai = new Uint8Array([
      66, 65, 73, 1, ...le32(1),
      ...le32(2),
      ...le32(4681), ...le32(1), ...vo(100, 0), ...vo(100, 500),
      ...le32(4682), ...le32(1), ...vo(200000, 0), ...vo(200000, 50),
      ...le32(1), ...vo(100, 0),
    ]);
    const idx = parseBai(bai);
    expect(idx[0].bins.get(4681)).toEqual([{ beg: { block: 100, within: 0 }, end: { block: 100, within: 500 } }]);
    expect(chunksFor(idx, 0, 10, 20)).toEqual([{ beg: { block: 100, within: 0 }, end: { block: 100, within: 500 } }]);
    expect(chunksFor(idx, 0, 16390, 16400)).toEqual([{ beg: { block: 200000, within: 0 }, end: { block: 200000, within: 50 } }]);
    expect(chunksFor(idx, 3, 0, 10)).toEqual([]);
    expect(readVirtualOffset(new Uint8Array(vo(70000, 7)), 0)).toEqual({ block: 70000, within: 7 });
  });
});
