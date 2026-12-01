/** @jest-environment node */

import { HtmlRenderer } from "./htmlRenderer";

describe("HtmlRenderer table of contents", () => {
  let warnSpy;
  let originalFetch;

  beforeEach(() => {
    originalFetch = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new Error("logo unavailable"));
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    global.fetch = originalFetch;
    warnSpy.mockRestore();
  });

  it("keeps classic labels and summaries separate from MyeloSeq presentation", async () => {
    const { html } = await new HtmlRenderer().render({
      patient: { caseId: "CASE-CLASSIC" },
      alterations: [
        { gene: "DNMT3A", variant: "p.Y735C", tier: "2", variant_summary: "Classic Tier 2 summary" },
        { gene: "TET2", variant: "p.Q548*", tier: "3", variant_summary: "Classic Tier 3 summary" },
      ],
    });
    expect(html).toContain("Case ID");
    expect(html).toContain("CASE-CLASSIC");
    expect(html).toContain("DNMT3A");
    expect(html).toContain("Variant Summary");
    expect(html).toContain("Classic Tier 2 summary");
    expect(html).not.toContain("Classic Tier 3 summary");
    expect(html).not.toContain("gene-symbol-cell");
    expect(html).not.toContain("<strong>Sample:</strong>");
  });

  it("contains fragment navigation inside the generated report document", async () => {
    const result = await new HtmlRenderer().render({
      patient: { caseId: "CASE-001" },
      alterations: [
        { gene: "TP53", variant: "p.R175H", tier: "1" },
      ],
      interpretations: [
        { caseId: "CASE-001", data: { notes: "Legacy embedded value" } },
      ],
    });

    expect(result.html).toContain("event.preventDefault()");
    expect(result.html).toContain("target.scrollIntoView");
    expect(result.html).toContain('closest(\'a[href^="#"]\')');
    expect(result.html).not.toContain("interpretations-data");
    expect(result.html).not.toContain("Legacy embedded value");
  });
});
