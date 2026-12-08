// Network side of the gOS read viewer prototype: HTTP range requests for a
// BAM (+ .bai) and an indexed FASTA (+ .fai). Decoding is in bamParse.js.

import { chunksFor, decodeRange, inflateBgzf, parseBai, parseBamHeader, virtualToIndex } from "./bamParse";

async function fetchBytes(url, start = null, end = null) {
  const headers = start != null ? { Range: `bytes=${start}-${end}` } : {};
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  // a server that ignores Range sends the whole file
  if (start != null && res.status === 200) return buf.subarray(start, end + 1);
  return buf;
}

const bamCache = new Map();

/** An indexed BAM over HTTP. `open(url, indexURL)` is cached per URL. */
export class BamFile {
  constructor(url, indexURL) {
    this.url = url;
    this.indexURL = indexURL || `${url}.bai`;
    this.ready = null;
  }

  static open(url, indexURL) {
    if (!bamCache.has(url)) bamCache.set(url, new BamFile(url, indexURL));
    return bamCache.get(url);
  }

  init() {
    if (!this.ready) {
      this.ready = (async () => {
        const [index, header] = await Promise.all([fetchBytes(this.indexURL).then(parseBai), this.readHeader()]);
        this.index = index;
        this.header = header;
        return this;
      })();
      this.ready.catch(() => {
        this.ready = null;
      });
    }
    return this.ready;
  }

  async readHeader() {
    // headers can be large (per-cell BAMs carry ~300 kB of @CO lines): grow the request until it parses
    for (let size = 1 << 16; size <= 1 << 26; size *= 4) {
      const bytes = await fetchBytes(this.url, 0, size - 1);
      const { data } = inflateBgzf(bytes, 0);
      const h = parseBamHeader(data);
      if (h) return h;
      if (bytes.length < size) break; // whole file read
    }
    throw new Error(`BAM header could not be read: ${this.url}`);
  }

  /** Reads overlapping chr:start-end (1-based, inclusive). */
  async fetch(chr, start, end) {
    await this.init();
    const refId = this.header.refIndex.get(`${chr}`);
    if (refId == null) return [];
    const beg = Math.max(0, start - 1);
    const chunks = chunksFor(this.index, refId, beg, end);
    const reads = [];
    for (const c of chunks) {
      // the end block can be up to 64 kB compressed
      const bytes = await fetchBytes(this.url, c.beg.block, c.end.block + 65535);
      const { data, blocks } = inflateBgzf(bytes, c.beg.block);
      const from = virtualToIndex(blocks, c.beg);
      const stop = virtualToIndex(blocks, c.end);
      if (from < 0) continue;
      decodeRange(data, from, stop, refId, beg, end).forEach((r) => reads.push(r));
    }
    // overlapping chunks can repeat a record
    const seen = new Set();
    const refs = this.header.refs;
    return reads.filter((r) => {
      r.refName = (id) => (refs[id] ? refs[id].name : `${id}`);
      const k = `${r.name}|${r.flag}|${r.start}|${r.cigar.map((x) => x.len + x.op).join("")}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
}

const faiCache = new Map();

/** Reference bases chr:start-end (1-based, inclusive) from an uncompressed indexed FASTA, upper case. */
export async function fetchReference(fastaURL, indexURL, chr, start, end) {
  const fai = indexURL || `${fastaURL}.fai`;
  if (!faiCache.has(fai)) {
    const p = fetch(fai)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} for ${fai}`);
        return r.text();
      })
      .then((txt) => {
        const m = new Map();
        txt.split("\n").forEach((line) => {
          const f = line.split("\t");
          if (f.length >= 5) m.set(f[0], { length: +f[1], offset: +f[2], lineBases: +f[3], lineWidth: +f[4] });
        });
        return m;
      });
    p.catch(() => faiCache.delete(fai));
    faiCache.set(fai, p);
  }
  const idx = await faiCache.get(fai);
  const name = idx.has(`${chr}`) ? `${chr}` : idx.has(`chr${chr}`) ? `chr${chr}` : `${chr}`.replace(/^chr/, "");
  const e = idx.get(name);
  if (!e) return null;
  const s0 = Math.max(0, start - 1);
  const e0 = Math.min(e.length, end);
  const byte = (i) => e.offset + Math.floor(i / e.lineBases) * e.lineWidth + (i % e.lineBases);
  const bytes = await fetchBytes(fastaURL, byte(s0), byte(e0 - 1));
  let out = "";
  for (let k = 0; k < bytes.length; k += 1) if (bytes[k] !== 10 && bytes[k] !== 13) out += String.fromCharCode(bytes[k]);
  return out.toUpperCase();
}
