import { buttonHref, buttonLabel, buttonSteps, chapterHref, hasPaperStory, italicRuns, linkedButton, normalizePaperStory, tumorHref } from "./paperStory";

// synthetic fixture
const raw = {
  format: "gos-paper-story/1",
  title: "Story",
  order: ["b", "a", "zz"],
  figures: { f1: { src: "x/1.png", label: "Fig. 1" }, f2: { label: "Fig. 2" } },
  buttons: {
    k1: { label: "Cells", report: "P1_x", tab: 7, heatmap: "cn", location: "7:1-10|12:5-9", select: ["c1", "c2"] },
    k2: { label: "Walks", report: "P1_x", tab: 14, walks: ["w1"] },
    k3: { label: "Cohort", view: "aligned" },
    bad: { label: "No report" },
  },
  chapters: [
    { id: "a", heading: "A", text: ["one"], figure: "f1", buttons: ["k1", "bad", "nope"] },
    { id: "b", heading: "B", text: ["two"], figure: "missing", buttons: ["k3"] },
  ],
  tumors: { P1_x: { name: "P1", headline: "h", lead: true, findings: [{ title: "t", text: ["x"], buttons: ["k2"] }, { title: "empty" }], chapters: ["a", "nope"] } },
};

describe("paper story", () => {
  const s = normalizePaperStory(raw);
  it("follows the order setting and drops what is unknown", () => {
    expect(s.chapters.map((c) => c.id)).toEqual(["b", "a"]);
    expect(s.chapters[1].buttons.map((b) => b.id)).toEqual(["k1"]);
    expect(s.chapters[1].figure.src).toBe("x/1.png");
    expect(s.chapters[0].figure).toBeNull();
    expect(s.figures.f2).toEqual({ id: "f2", src: null, label: "Fig. 2", title: "", ratio: null }); // held back: a line, no picture
    expect(s.tumors.P1_x.findings).toHaveLength(1);
    expect(s.tumors.P1_x.chapters).toEqual(["a"]);
    expect(normalizePaperStory({ format: "other" })).toBeNull();
    expect(normalizePaperStory(null)).toBeNull();
  });
  it("links with the open dataset", () => {
    const href = "https://x.org/app/?dataset=old&report=P9&tab=3#z";
    expect(buttonHref(s.buttons.k1, "ds2", href)).toBe("https://x.org/app/?dataset=ds2&report=P1_x&tab=7&story=k1");
    expect(buttonHref(s.buttons.k3, "ds2", href)).toBe("https://x.org/app/?dataset=ds2&scview=aligned");
    expect(tumorHref("P1_x", "ds2", href)).toBe("https://x.org/app/?dataset=ds2&report=P1_x&tab=12");
  });
  it("links to a chapter of the cohort story", () => {
    expect(chapterHref("a", "ds2", "https://x.org/app/?dataset=old&report=P9")).toBe("https://x.org/app/?dataset=ds2&scview=story&chapter=a");
  });
  it("finds the linked button only on its own tumor", () => {
    expect(linkedButton(s, "?story=k1", "P1_x").id).toBe("k1");
    expect(linkedButton(s, "?story=k1", "P2")).toBeNull();
    expect(linkedButton(s, "?story=k3", "P1_x")).toBeNull();
    expect(linkedButton(s, "", "P1_x")).toBeNull();
  });
  it("orders the steps, the tab last", () => {
    expect(buttonSteps(s.buttons.k1).map((x) => x.type)).toEqual(["heatmap", "location", "select", "tab", "show-heatmap"]);
    expect(buttonSteps({ ...s.buttons.k2, color: "state" }).map((x) => x.type)).toEqual(["walks", "color", "tab"]);
    expect(buttonSteps(s.buttons.k2)).toEqual([{ type: "walks", value: ["w1"] }, { type: "tab", value: "14" }]);
    expect(buttonSteps(s.buttons.k3)).toEqual([]);
  });
  it("drops the tumor name from a label on the tumor's own page", () => {
    expect(buttonLabel({ label: "P1: cells" }, "P1")).toBe("Cells");
    expect(buttonLabel({ label: "P1: *EGFR* copies" }, "P1")).toBe("*EGFR* copies");
    expect(buttonLabel({ label: "P1: cells" }, "P2")).toBe("P1: cells");
    expect(buttonLabel({ label: "P1: cells" })).toBe("P1: cells");
  });
  it("sets gene names in italics", () => {
    expect(italicRuns("the *EGFR* gene")).toEqual([{ text: "the ", italic: false }, { text: "EGFR", italic: true }, { text: " gene", italic: false }]);
    expect(italicRuns("2 * 3 * 4")).toEqual([{ text: "2 * 3 * 4", italic: false }]);
  });
  it("is opt-in per dataset", () => {
    expect(hasPaperStory({ scDefaults: { paperStory: true } })).toBe(true);
    expect(hasPaperStory({})).toBe(false);
    expect(hasPaperStory(null)).toBe(false);
  });
});
