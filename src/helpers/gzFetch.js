/* global DecompressionStream */
// Pre-gzipped data files through <data root>/gz_index.json (brief 66), shared by the single-cell loaders and
// loadArrowTable (brief 76: coverage.arrow files of 1 kb pseudobulk graphs are ~32 MB each, ~13 MB gzipped).
// The web server does not compress responses, so a big file can have a <file>.gz sibling listed in gz_index.json
// with its source's size and mtime. The .gz is used only while the source is unchanged (HEAD size + mtime), so a
// stale .gz is never read; any problem (no index, no entry, stale, no DecompressionStream, error) gives null and
// the caller loads the plain file.
import axios from "axios";
import { isMissingDataResponse } from "./dataAvailability";
import { GZ_INDEX_FILE, dataRootOf, parseGzIndex, sourceIsFresh } from "./singleCell/gzIndex";

// gz_index.json of each data root, fetched once (empty set when absent): which files have a .gz sibling
const gzIndexCache = new Map();
export function gzIndexFor(path, root = dataRootOf(path)) {
  if (!root) return Promise.resolve(null);
  if (!gzIndexCache.has(root)) {
    gzIndexCache.set(
      root,
      axios
        .get(`${root}${GZ_INDEX_FILE}`, { responseType: "json" })
        .then((r) => (isMissingDataResponse(r) ? new Map() : parseGzIndex(r.data)))
        .catch(() => new Map())
    );
  }
  return gzIndexCache.get(root);
}

const sourceFreshCache = new Map();
/** HEAD of the source file: still the size / mtime the .gz was built from? (once per source) */
export function sourceFresh(path, entry, root = dataRootOf(path)) {
  const url = `${root}${entry.source}`;
  if (!sourceFreshCache.has(url)) {
    sourceFreshCache.set(
      url,
      axios
        .head(url)
        .then((r) => sourceIsFresh(entry, r.headers))
        .catch(() => false)
    );
  }
  return sourceFreshCache.get(url);
}

/**
 * A binary file (genes/hg19.arrow 38 MB -> 9 MB; a 1 kb coverage.arrow 32 MB -> 13 MB) through its fresh .gz
 * sibling listed in <root>gz_index.json, as an ArrayBuffer, or null (no index / entry, stale source, no
 * DecompressionStream, any error). `root` defaults to the path's data root ("<dataset>/data/").
 */
export async function tryGzArrayBuffer(path, root = dataRootOf(path), cancelToken = undefined) {
  try {
    if (typeof DecompressionStream === "undefined" || !root || !`${path}`.startsWith(root)) return null;
    const index = await gzIndexFor(path, root);
    const entry = index && index.get(`${path}`.slice(root.length).split(/[?#]/)[0]);
    if (!entry) return null;
    // the HEAD check and the .gz download run together (one round trip, not two in series); the .gz is used only if fresh
    const gz = axios.get(`${`${path}`.split(/[?#]/)[0]}.gz`, { cancelToken, responseType: "arraybuffer" });
    gz.catch(() => null);
    if (!(await sourceFresh(path, entry, root))) return null;
    const response = await gz;
    if (isMissingDataResponse(response)) return null;
    const stream = new Blob([response.data]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).arrayBuffer();
  } catch (error) {
    return null;
  }
}
