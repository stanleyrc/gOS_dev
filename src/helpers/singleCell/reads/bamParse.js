// Minimal BAM / BAI / BGZF decoding for the gOS read viewer prototype
// (feature/reads-viewer-proto). Pure functions over Uint8Array: no network,
// no d3, no igv.js, so it can be unit tested with synthetic fixtures.
// Spec: SAMv1 section 4 (BGZF, BAM records, BAI index).

import pako from "pako";

const { inflateRaw } = pako;

const CIGAR_OPS = "MIDNSHP=X";
const SEQ_CODES = "=ACMGRSVTWYHKDBN";

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const i32 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
const u32 = (b, o) => i32(b, o) >>> 0;

/** A virtual file offset (uint64 at o) as { block: compressed offset of the BGZF block, within: offset inside the inflated block }. */
export function readVirtualOffset(b, o) {
  const lo = u32(b, o);
  const hi = u32(b, o + 4);
  return { block: hi * 65536 + (lo >>> 16), within: lo & 0xffff };
}

const voCompare = (a, b) => a.block - b.block || a.within - b.within;

/**
 * Inflate consecutive BGZF blocks of `bytes` (which starts at file offset `fileOffset`).
 * Returns { data: Uint8Array, blocks: [{ file, data }] } where blocks[i].data is the
 * position of the block's first inflated byte in `data`. A trailing partial block is left out.
 */
export function inflateBgzf(bytes, fileOffset = 0) {
  const parts = [];
  const blocks = [];
  let p = 0;
  let total = 0;
  while (p + 18 <= bytes.length) {
    if (bytes[p] !== 31 || bytes[p + 1] !== 139) throw new Error(`not a BGZF block at byte ${fileOffset + p}`);
    const xlen = u16(bytes, p + 10);
    // BSIZE lives in the "BC" extra subfield
    let bsize = -1;
    for (let q = p + 12; q < p + 12 + xlen; ) {
      const slen = u16(bytes, q + 2);
      if (bytes[q] === 66 && bytes[q + 1] === 67) bsize = u16(bytes, q + 4);
      q += 4 + slen;
    }
    if (bsize < 0) throw new Error("BGZF block without BSIZE");
    const size = bsize + 1;
    if (p + size > bytes.length) break;
    const cdata = bytes.subarray(p + 12 + xlen, p + size - 8);
    const isize = u32(bytes, p + size - 4);
    const out = isize ? inflateRaw(cdata) : new Uint8Array(0);
    blocks.push({ file: fileOffset + p, data: total });
    parts.push(out);
    total += out.length;
    p += size;
  }
  const data = new Uint8Array(total);
  let at = 0;
  parts.forEach((x) => {
    data.set(x, at);
    at += x.length;
  });
  return { data, blocks, consumed: p };
}

/** Position in inflated data of a virtual offset, or -1 if its block was not inflated. */
export function virtualToIndex(blocks, vo) {
  const b = blocks.find((x) => x.file === vo.block);
  return b ? b.data + vo.within : -1;
}

/** BAM header from inflated bytes: { text, refs: [{ name, length }], refIndex: Map(name -> id), end } or null if more bytes are needed. */
export function parseBamHeader(d) {
  if (d.length < 12) return null;
  if (d[0] !== 66 || d[1] !== 65 || d[2] !== 77 || d[3] !== 1) throw new Error("not a BAM file");
  const lText = i32(d, 4);
  if (d.length < 8 + lText + 4) return null;
  let text = "";
  for (let k = 0; k < lText; k += 65536) text += String.fromCharCode.apply(null, d.subarray(8 + k, 8 + Math.min(lText, k + 65536)));
  let p = 8 + lText;
  const nRef = i32(d, p);
  p += 4;
  const refs = [];
  for (let r = 0; r < nRef; r += 1) {
    if (p + 4 > d.length) return null;
    const l = i32(d, p);
    if (p + 4 + l + 4 > d.length) return null;
    const name = String.fromCharCode.apply(null, d.subarray(p + 4, p + 4 + l - 1));
    refs.push({ name, length: i32(d, p + 4 + l) });
    p += 8 + l;
  }
  const refIndex = new Map();
  refs.forEach((r, id) => {
    refIndex.set(r.name, id);
    // chr-insensitive lookups ("7" or "chr7")
    const alt = r.name.startsWith("chr") ? r.name.slice(3) : `chr${r.name}`;
    if (!refIndex.has(alt)) refIndex.set(alt, id);
  });
  return { text, refs, refIndex, end: p };
}

/** BAI index: [{ bins: Map(bin -> [{ beg, end }]), linear: [vo] }] per reference. */
export function parseBai(b) {
  if (!(b[0] === 66 && b[1] === 65 && b[2] === 73 && b[3] === 1)) throw new Error("not a BAI index");
  const nRef = i32(b, 4);
  let p = 8;
  const refs = [];
  for (let r = 0; r < nRef; r += 1) {
    const bins = new Map();
    const nBin = i32(b, p);
    p += 4;
    for (let k = 0; k < nBin; k += 1) {
      const bin = u32(b, p);
      const nChunk = i32(b, p + 4);
      p += 8;
      const chunks = [];
      for (let c = 0; c < nChunk; c += 1) {
        chunks.push({ beg: readVirtualOffset(b, p), end: readVirtualOffset(b, p + 8) });
        p += 16;
      }
      bins.set(bin, chunks);
    }
    const nIntv = i32(b, p);
    p += 4;
    const linear = [];
    for (let k = 0; k < nIntv; k += 1) {
      linear.push(readVirtualOffset(b, p));
      p += 8;
    }
    refs.push({ bins, linear });
  }
  return refs;
}

/** Bins that may hold alignments overlapping [beg, end) (0-based), SAMv1 5.3. */
export function reg2bins(beg, end) {
  const out = [0];
  const e = end - 1;
  const add = (shift, offset) => {
    for (let k = offset + (beg >> shift); k <= offset + (e >> shift); k += 1) out.push(k);
  };
  add(26, 1);
  add(23, 9);
  add(20, 73);
  add(17, 585);
  add(14, 4681);
  return out;
}

/** Merged chunks of the index to read for [beg, end) on reference `refId`. */
export function chunksFor(index, refId, beg, end) {
  const ref = index[refId];
  if (!ref) return [];
  const lin = ref.linear.length ? ref.linear[Math.min(beg >> 14, ref.linear.length - 1)] : null;
  const chunks = [];
  reg2bins(beg, end).forEach((bin) => {
    (ref.bins.get(bin) || []).forEach((c) => {
      if (!lin || voCompare(c.end, lin) > 0) chunks.push(c);
    });
  });
  // bin 37450 is the samtools pseudo-bin (mapped / unmapped counts), never alignments
  chunks.sort((a, b) => voCompare(a.beg, b.beg));
  const merged = [];
  chunks.forEach((c) => {
    const last = merged[merged.length - 1];
    // same or adjacent block: one request
    if (last && c.beg.block <= last.end.block + 65536) {
      if (voCompare(c.end, last.end) > 0) last.end = c.end;
    } else merged.push({ beg: { ...c.beg }, end: { ...c.end } });
  });
  return merged;
}

function decodeTags(d, p, end) {
  const tags = {};
  while (p + 3 <= end) {
    const key = String.fromCharCode(d[p], d[p + 1]);
    const type = String.fromCharCode(d[p + 2]);
    p += 3;
    let v;
    switch (type) {
      case "A": v = String.fromCharCode(d[p]); p += 1; break;
      case "c": v = (d[p] << 24) >> 24; p += 1; break;
      case "C": v = d[p]; p += 1; break;
      case "s": v = (u16(d, p) << 16) >> 16; p += 2; break;
      case "S": v = u16(d, p); p += 2; break;
      case "i": v = i32(d, p); p += 4; break;
      case "I": v = u32(d, p); p += 4; break;
      case "f": v = new DataView(d.buffer, d.byteOffset + p, 4).getFloat32(0, true); p += 4; break;
      case "Z":
      case "H": {
        let q = p;
        while (q < end && d[q] !== 0) q += 1;
        v = String.fromCharCode.apply(null, d.subarray(p, q));
        p = q + 1;
        break;
      }
      case "B": {
        const sub = String.fromCharCode(d[p]);
        const n = i32(d, p + 1);
        const size = { c: 1, C: 1, s: 2, S: 2, i: 4, I: 4, f: 4 }[sub] || 1;
        const arr = [];
        for (let k = 0; k < n; k += 1) {
          const o = p + 5 + k * size;
          arr.push(size === 1 ? (sub === "c" ? (d[o] << 24) >> 24 : d[o]) : size === 2 ? (sub === "s" ? (u16(d, o) << 16) >> 16 : u16(d, o)) : sub === "f" ? new DataView(d.buffer, d.byteOffset + o, 4).getFloat32(0, true) : sub === "I" ? u32(d, o) : i32(d, o));
        }
        v = arr;
        p += 5 + n * size;
        break;
      }
      default:
        return tags; // unknown type: stop rather than misread
    }
    tags[key] = v;
  }
  return tags;
}

/** One BAM record at d[p] (p at block_size). Returns { read, next } or null if the record is incomplete. */
export function decodeRecord(d, p) {
  if (p + 4 > d.length) return null;
  const size = i32(d, p);
  const end = p + 4 + size;
  if (end > d.length) return null;
  const refId = i32(d, p + 4);
  const pos = i32(d, p + 8);
  const lName = d[p + 12];
  const mapq = d[p + 13];
  const nCigar = u16(d, p + 16);
  const flag = u16(d, p + 18);
  const lSeq = i32(d, p + 20);
  const mateRefId = i32(d, p + 24);
  const matePos = i32(d, p + 28);
  const tlen = i32(d, p + 32);
  let q = p + 36;
  const name = String.fromCharCode.apply(null, d.subarray(q, q + lName - 1));
  q += lName;
  const cigar = [];
  let refLen = 0;
  for (let k = 0; k < nCigar; k += 1) {
    const x = u32(d, q);
    const op = CIGAR_OPS[x & 15];
    const len = x >>> 4;
    cigar.push({ op, len });
    if (op === "M" || op === "D" || op === "N" || op === "=" || op === "X") refLen += len;
    q += 4;
  }
  const seqChars = new Array(lSeq);
  for (let k = 0; k < lSeq; k += 1) {
    const byte = d[q + (k >> 1)];
    seqChars[k] = SEQ_CODES[k & 1 ? byte & 15 : byte >> 4];
  }
  const seq = seqChars.join("");
  q += (lSeq + 1) >> 1;
  const qual = d.subarray(q, q + lSeq);
  const missingQual = lSeq > 0 && qual[0] === 0xff;
  q += lSeq;
  const tags = decodeTags(d, q, end);
  return {
    read: {
      name,
      refId,
      start: pos, // 0-based
      end: pos + refLen, // 0-based, exclusive
      mapq,
      flag,
      strand: flag & 16 ? "-" : "+",
      cigar,
      seq,
      qual: missingQual ? null : Array.from(qual),
      mateRefId,
      matePos,
      tlen,
      tags,
    },
    next: end,
  };
}

/** Flag helpers igv.js users filter on. */
export const isUnmapped = (r) => (r.flag & 4) !== 0;
export const isSecondary = (r) => (r.flag & 256) !== 0;
export const isDuplicate = (r) => (r.flag & 1024) !== 0;
export const isQcFail = (r) => (r.flag & 512) !== 0;
export const isSupplementary = (r) => (r.flag & 2048) !== 0;

/**
 * Reads overlapping [beg, end) on refId from inflated chunk data starting at `startIndex`.
 * Stops at the first record past `end` (BAM is coordinate sorted) or at `stopIndex`.
 */
export function decodeRange(d, startIndex, stopIndex, refId, beg, end) {
  const reads = [];
  let p = startIndex;
  while (p < d.length && (stopIndex < 0 || p < stopIndex)) {
    const rec = decodeRecord(d, p);
    if (!rec) break;
    const r = rec.read;
    p = rec.next;
    if (r.refId !== refId || r.start >= end) {
      if (r.refId > refId || (r.refId === refId && r.start >= end)) break;
      continue;
    }
    if (r.end > beg && !isUnmapped(r)) reads.push(r);
  }
  return reads;
}
