/** @jest-environment node */
// brief 66: a per-cell complex.json missing from the web copy resolves from the dataset's graph bundles
jest.mock("d3", () => {
  const chain = new Proxy(function chainFn() {}, { get: (t, p) => (p === Symbol.toPrimitive ? () => 0 : chain), apply: () => chain });
  return new Proxy({}, { get: (t, p) => (p === "__esModule" ? true : chain) });
});
jest.mock("axios", () => {
  const fn = { get: jest.fn(), head: jest.fn(), isCancel: () => false };
  return { __esModule: true, default: fn, ...fn };
});

const ROOT = "https://h.org/gOS/data/";
const g = { intervals: { t: 1, n: 1, k: ["iid", "y"], c: [[1], [3]] }, settings: { raw: {} } };
const bundle = { format: "gos-sc-graph-bundle", version: 1, units: { "T0/c1": { size: 1, mtime: 1, g } }, no_graph: [], mutations: [] };
const notFound = () => Object.assign(new Error("404"), { response: { status: 404 } });
const json = (data) => ({ data, headers: { "content-type": "application/json" } });

jest.setTimeout(60000);

describe("tryGet graph bundle fallback", () => {
  it("serves <unit>/complex.json from the bundle named in cells_bundle_index.json when the file is absent", async () => {
    jest.resetModules();
    const axios = require("axios").default;
    const { tryGet } = require("./loaders");
    const seen = [];
    axios.get.mockImplementation(async (url) => {
      seen.push(url);
      if (url.endsWith("cells_bundle_index.json")) return json({ schemaVersion: 1, units: { "T0/c1": "P/cells_bundle.json" } });
      if (url.endsWith("P/cells_bundle.json")) return json(bundle);
      throw notFound();
    });
    const r = await tryGet(`${ROOT}T0/c1/complex.json`);
    expect(r.status).toBe("ok");
    expect(r.data).toEqual({ intervals: [{ iid: 1, y: 3 }], settings: {} });
    const again = await tryGet(`${ROOT}T0/c1/complex.json`);
    expect(again.fromBundle).toBe(true);
    expect(seen.filter((u) => u.endsWith("T0/c1/complex.json")).length).toBe(1); // second read from memory
    const none = await tryGet(`${ROOT}T0/c9/complex.json`);
    expect(none.status).toBe("missing");
  });
});
