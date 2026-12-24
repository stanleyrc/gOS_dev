import { kindText, parseGraphSet, tabSources } from "./graphSet";

const doc = {
  label: "Graphs: test set",
  new_name: "the test set",
  sources: [
    { what: "Walks", from: "in_use", tabs: [14] },
    { what: "Copy number", from: "new", tabs: [7, 14] },
    { what: "SNVs", from: "other", tabs: [7] },
    { what: "Balance", from: "none", tabs: ["7"] },
    { what: "Everywhere", from: "in_use" },
    { what: "odd", from: "elsewhere" },
    null,
  ],
};

describe("graphSet", () => {
  it("keeps usable rows, new graphs first", () => {
    const s = parseGraphSet(doc);
    expect(s.sources.map((r) => r.what)).toEqual(["Copy number", "Walks", "Everywhere", "Balance", "SNVs"]);
    expect(s.newName).toBe("the test set");
  });
  it("is null without a label", () => {
    expect(parseGraphSet(null)).toBeNull();
    expect(parseGraphSet({ sources: [] })).toBeNull();
  });
  it("lists what a tab takes from which graphs", () => {
    const s = parseGraphSet(doc);
    expect(tabSources(s, "14")).toEqual([{ from: "new", items: ["Copy number"] }, { from: "in_use", items: ["Walks", "Everywhere"] }]);
    expect(tabSources(s, 7)).toEqual([{ from: "new", items: ["Copy number"] }, { from: "in_use", items: ["Everywhere"] }, { from: "none", items: ["Balance"] }]);
    expect(tabSources(null, 7)).toEqual([]);
  });
  it("names the kinds", () => {
    expect(kindText("new", "set a")).toBe("from set a");
    expect(kindText("in_use", "set a")).toBe("from the graphs in use");
  });
});
