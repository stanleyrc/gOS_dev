/** @jest-environment node */
/* eslint-disable import/first */

const { Blob: NodeBlob } = require("buffer");

global.Blob = NodeBlob;

const JSZip = require("jszip");

jest.mock("./browseScope", () => ({
  datasetHasField: (dataset, fieldId) =>
    (dataset?.fields || []).some(
      (field) => (field.id || field.name) === fieldId,
    ),
}));

const {
  buildMyeloSeqDocxModel,
  DOCX_MIME_TYPE,
  MyeloSeqDocxRenderer,
} = require("./myeloSeqDocxRenderer");

const report = {
  patient: {
    caseId: "CASE-001",
    tumorType: "AML",
    tumorDetails: "Acute myeloid leukemia",
    disease: "Myeloid neoplasm",
    primarySite: "Bone marrow",
  },
  metadata: {
    specimen_type: "Peripheral blood",
    clinical_history: "MPN",
    purity: 0.42,
    ploidy: 2.1,
  },
  author: "Test User",
  notes: "Extra gOS note",
  alterations: [
    {
      uid: "finding-jak2",
      gene: "JAK2",
      variant: "c.1849G>T, p.V617F",
      tier: "1",
      type: "SNV",
      eventType: "snv",
      VAF: 0.477,
      depth: 1974,
      transcript: "NM_004972.4",
      variant_summary: "JAK2 variant summary",
      effect_description: "Must not become Comments",
      therapeutics: ["Ruxolitinib"],
    },
    {
      uid: "finding-bcr-abl1",
      gene: "BCR::ABL1",
      variant: "BCR(14)::ABL1(2)",
      tier: "2",
      type: "Fusion",
      eventType: "fusion",
      locus: "chr22:23632600::chr9:133729451",
      variant_summary: "BCR::ABL1 variant summary",
    },
  ],
};

async function unpackDocumentXml(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const zip = await JSZip.loadAsync(bytes);
  return {
    bytes,
    documentXml: await zip.file("word/document.xml").async("string"),
    stylesXml: await zip.file("word/styles.xml").async("string"),
  };
}

describe("MyeloSeqDocxRenderer model", () => {
  it("exports the backend pair and unmodified Comments while retaining the source case ID", async () => {
    const id = "TM26-240-0650-B26-6895_v1_TM26-240-0650-Q26-5679_RNA_v1";
    const summary = "[Curated: PMKB heme_pmkbdb_July28_2026.csv] Oncogenic. [PMID: 123]";
    const input = {
      ...report,
      patient: { ...report.patient, caseId: id },
      metadata: { ...report.metadata, pair: "TM26-240-0650" },
      alterations: [
        { ...report.alterations[0], variant_summary: summary },
        { ...report.alterations[1], variant_summary: "[PMID: 456] Keep [later.csv]" },
      ],
    };
    const model = buildMyeloSeqDocxModel(input);
    expect(model.specimenFacts[0]).toEqual({ label: "Sample", value: "TM26-240-0650" });
    expect(model.caseId).toBe(id);
    const { blob, filename } = await new MyeloSeqDocxRenderer().render(input);
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml).toContain("TM26-240-0650</w:t>");
    expect(documentXml).not.toContain(id);
    expect(filename).toContain(id);
    expect(documentXml).toContain("[Curated: PMKB heme_pmkbdb_July28_2026.csv] Oncogenic. [PMID: 123]");
    expect(documentXml).toContain("[PMID: 456] Keep [later.csv]");
    expect(input.alterations[0].variant_summary).toBe(summary);
    expect(input.patient.caseId).toBe(id);
  });

  it("derives only approved specimen facts, result columns, and interpretations", () => {
    const model = buildMyeloSeqDocxModel(report);

    expect(model.specimenFacts).toEqual([
      { label: "Sample", value: "CASE-001" },
      { label: "Specimen Type", value: "Bone marrow" },
      { label: "Clinical History", value: "NA" },
    ]);
    expect([...model.resultTables].reverse().map(({ title, columns }) => ({ title, columns })))
      .toEqual([
        {
          title: "DNA Sequencing results",
          columns: [
            "Gene",
            "Variant",
            "Tier",
            "Variant Type",
            "VAF(%)",
            "Depth",
            "Transcript",
          ],
        },
        {
          title: "Targeted RNA Sequencing results",
          columns: ["Gene(Exon)", "Tier", "Variant Type", "Locus"],
        },
      ]);
    expect(model.resultTables[0]).toMatchObject({
      width: 10800,
      columnWidths: [3132, 864, 2268, 4536],
    });
    expect(model.resultTables[0].rows[0].map(({ value }) => value)).toEqual([
      "BCR(14)::ABL1(2)",
      "2",
      "FUSION",
      "chr22:23632600-chr9:133729451",
    ]);
    expect(model.tierSections).toEqual([
      {
        tier: "1",
        findings: [
          {
            lines: [
              { label: "Variant", value: "JAK2, c.1849G>T, p.V617F" },
              { label: "Comments", value: "JAK2 variant summary" },
            ],
          },
        ],
      },
      {
        tier: "2",
        findings: [
          {
            lines: [
              { label: "Gene Fusion", value: "BCR(14)::ABL1(2)" },
              {
                label: "Breakpoint",
                value: "chr22:23632600-chr9:133729451",
              },
              { label: "Comments", value: "BCR::ABL1 variant summary" },
            ],
          },
        ],
      },
    ]);
    expect(JSON.stringify(model)).not.toContain("Must not become Comments");
    expect(JSON.stringify(model)).not.toContain("Extra gOS note");
    expect(JSON.stringify(model)).not.toContain("Ruxolitinib");
  });

  it("replaces all result models with the insufficient-quality message when QC fails", () => {
    const model = buildMyeloSeqDocxModel({
      ...report,
      metadata: { ...report.metadata, qcEvaluation: "FAIL" },
    });

    expect(model.qcFailure).toEqual({
      message: "DNA/RNA QUANTITY/QUALITY NOT SUFFICIENT",
      note: "Please refer to peripheral blood NGS findings.",
    });
    expect(model.resultTables).toEqual([]);
    expect(model.tierSections).toEqual([]);
  });

  it("uses the fusion gene field when Variant only describes the fusion", () => {
    const model = buildMyeloSeqDocxModel({
      alterations: [
        {
          gene: "RUNX1::RUNX1T1",
          variant: "In-Frame Fusion Exon 3::Exon 3",
          tier: "1",
          type: "Fusion",
          locus: "21:36159848-37377215,8:92966953-93115764",
        },
        {
          gene: "",
          variant: "Legacy Fusion Exon 1::Exon 2",
          tier: "2",
          type: "Fusion",
        },
      ],
    });

    expect(model.resultTables[0].columns).toEqual([
      "Gene(Exon)",
      "Tier",
      "Variant Type",
      "Locus",
    ]);
    expect(
      model.resultTables[0].rows.map((row) =>
        row.map((cell) => cell.value),
      ),
    ).toEqual([
      [
        "RUNX1(3)::RUNX1T1(3)",
        "1",
        "FUSION",
        "chr21:36159848-37377215-chr8:92966953-93115764",
      ],
      ["Legacy Fusion Exon 1::Exon 2", "2", "FUSION", ""],
    ]);
    expect(model.tierSections[0].findings[0].lines[0]).toEqual({
      label: "Gene Fusion",
      value: "RUNX1(3)::RUNX1T1(3)",
    });
    expect(model.tierSections[0].findings[0].lines[1]).toEqual({
      label: "Breakpoint",
      value: model.resultTables[0].rows[0][3].value,
    });
    expect(model.tierSections[1].findings[0].lines[0]).toEqual({
      label: "Gene Fusion",
      value: "Legacy Fusion Exon 1::Exon 2",
    });
  });

  it.each([
    ["NM_013986.4::NM_002017.5", "EWSR1(NM_013986.4:exon 7) :: FLI1(NM_002017.5:exon 6)"],
    [undefined, "EWSR1(7)::FLI1(6)"],
  ])("uses one fusion identity in the model and Word document, with transcripts %j", async (transcript, identity) => {
    const source = { alterations: [{
      gene: "EWSR1::FLI1", variant: "In-Frame Fusion Exon 7::Exon 6", tier: "1", type: "Fusion",
      transcript, locus: "22:29683123,11:128651853",
    }] };
    const model = buildMyeloSeqDocxModel(source);
    expect(model.resultTables[0].rows[0][0].value).toBe(identity);
    expect(model.tierSections[0].findings[0].lines[0]).toEqual({ label: "Gene Fusion", value: identity });
    expect(model.resultTables[0].rows[0][3].value).toBe("chr22:29683123-chr11:128651853");
    expect(model.tierSections[0].findings[0].lines[1]).toEqual({
      label: "Breakpoint", value: "chr22:29683123-chr11:128651853",
    });
    const { blob } = await new MyeloSeqDocxRenderer().render(source);
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml.split(identity)).toHaveLength(3);
  });

  it("uses the selected specimen without a schema field and keeps Clinical History unmapped", () => {
    const model = buildMyeloSeqDocxModel({
      ...report,
      dataset: {
        schema: [{ id: "disease" }],
        fields: [{ id: "disease" }],
      },
      patient: {
        ...report.patient,
        disease: "Allowed disease",
        tumorType: "SCHEMA-OMITTED-TYPE",
        tumorDetails: "SCHEMA-OMITTED-DETAILS",
      },
      metadata: {
        specimen_type: "SCHEMA-OMITTED-SPECIMEN",
        clinical_history: "SCHEMA-OMITTED-HISTORY",
        disease: "Allowed disease",
      },
      alterations: [],
    });

    expect(model.specimenFacts).toEqual([
      { label: "Sample", value: "CASE-001" },
      { label: "Specimen Type", value: "Bone marrow" },
      { label: "Clinical History", value: "NA" },
    ]);
    expect(model.resultTables.map(({ negativeLabel }) => negativeLabel)).toEqual([
      "Coding (non-synonymous) variants",
      "The following fusions were detected in the tumor:",
    ]);
    expect(model.tierSections).toEqual([]);
    expect(JSON.stringify(model)).not.toContain("Allowed disease");
    expect(JSON.stringify(model)).not.toContain("SCHEMA-OMITTED");
  });

  it("omits unavailable optional result columns without placeholders", () => {
    const model = buildMyeloSeqDocxModel({
      patient: { caseId: "CASE-EMPTY" },
      metadata: {},
      alterations: [
        { gene: "TP53", variant: "p.R175H", tier: "2", type: "SNV" },
      ],
    });

    expect(model.specimenFacts).toEqual([
      { label: "Sample", value: "CASE-EMPTY" },
      { label: "Specimen Type", value: "NA" },
      { label: "Clinical History", value: "NA" },
    ]);
    expect(model.resultTables).toHaveLength(2);
    expect(model.resultTables[1].negativeLabel).toBe("The following fusions were detected in the tumor:");
    expect(model.resultTables[0].columns).toEqual([
      "Gene",
      "Variant",
      "Tier",
      "Variant Type",
    ]);
    expect(JSON.stringify(model)).not.toContain("N/A");
  });

  it.each([3, "3"])("keeps selected Tier %p findings without Comments in the model and DOCX", async (tier) => {
    const input = {
      alterations: [
        {
          gene: "TET2",
          variant: "p.Gln548Ter",
          tier,
          type: "SNV",
          variant_summary: "Selected Tier 3 interpretation",
        },
      ],
    };
    const model = buildMyeloSeqDocxModel(input);

    expect(model.tierSections).toEqual([
      {
        tier: "3",
        findings: [
          {
            lines: [
              { label: "Variant", value: "TET2, p.Q548*" },
            ],
          },
        ],
      },
    ]);
    expect(model.resultTables[0].rows[0][0].value).toBe("TET2");
    const { blob } = await new MyeloSeqDocxRenderer().render(input);
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml).toContain("TET2, p.Q548*");
    expect(documentXml).toContain("Tier 3:");
    expect(documentXml).toContain("Tier 3 - variants with likely benign or unknown clinical significance.");
    expect(documentXml).not.toContain("Comments:");
    expect(documentXml).not.toContain("Selected Tier 3 interpretation");
    expect(input.alterations[0].variant_summary).toBe("Selected Tier 3 interpretation");
  });

  it("omits Tier 3 fusion comments without changing Tier 1/2 summaries or the source", async () => {
    const fusion = { ...report.alterations[1], tier: 3, variant_summary: "Hidden Tier 3 fusion summary" };
    const input = { alterations: [...report.alterations, fusion] };
    const original = JSON.stringify(input);
    const { blob } = await new MyeloSeqDocxRenderer().render(input);
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml).toContain("JAK2 variant summary");
    expect(documentXml).toContain("BCR::ABL1 variant summary");
    expect(documentXml.match(/Comments:/g)).toHaveLength(2);
    expect(documentXml).not.toContain("Hidden Tier 3 fusion summary");
    expect(buildMyeloSeqDocxModel(input).tierSections[2].findings[0].lines).toEqual([
      { label: "Gene Fusion", value: "BCR(14)::ABL1(2)" },
      { label: "Breakpoint", value: "chr22:23632600-chr9:133729451" },
    ]);
    expect(JSON.stringify(input)).toBe(original);
  });

  it("puts coding annotation first with a comma in the table and interpretation", () => {
    const finding = { ...report.alterations[0], variant: "p.Val617Phe / c.1849G>T" };
    const model = buildMyeloSeqDocxModel({ alterations: [finding] });
    expect(model.resultTables[0].rows[0][1].value).toBe("c.1849G>T, p.V617F");
    expect(model.tierSections[0].findings[0].lines[0].value).toBe("JAK2, c.1849G>T, p.V617F");
    expect(finding.variant).toBe("p.Val617Phe / c.1849G>T");
  });

  it("labels FLT3 INDEL size in Variant Type without an extra column", () => {
    const alterations = [
      { gene: "FLT3", tier: "1", variant_type: "indel", type: "Inframe", variant: "p.Glu598_Tyr599insValThrGlySerSerAspAsnGluTyrPheTyrValAspPheArgGluTyrGlu / c.1740_1793dup" },
      { gene: "FLT3", variant_type: "snv", type: "Missense", variant: "c.2503G>T" },
      { gene: "CALR", variant_type: "indel", variant: "c.1154_1155insTTGTC" },
      { gene: "BCR::ABL1", variant_type: "fusion", type: "Other", variant: "BCR(14)::ABL1(2)" },
    ];
    const model = buildMyeloSeqDocxModel({ alterations });
    const dna = model.resultTables[1];
    expect(dna.columns).not.toContain("Insertion Size");
    expect(dna.rows.map((row) => row[3].value)).toEqual(["INDEL 54(bp)", "SNV", "INDEL"]);
    expect(dna.rows[0][1].value).toBe("c.1740_1793dup, p.V581_E598dup");
    expect(model.tierSections[0].findings[0].lines[0].value).toBe("FLT3, c.1740_1793dup, p.V581_E598dup");
    expect(model.resultTables[0].rows[0][2].value).toBe("FUSION");
    const withoutItd = buildMyeloSeqDocxModel({ alterations: alterations.slice(1) });
    expect(withoutItd.resultTables[1].columns).not.toContain("Insertion Size");
    const invalidItd = buildMyeloSeqDocxModel({ alterations: [{ gene: "FLT3", variant_type: "INDEL", variant: "p.only" }] });
    expect(invalidItd.resultTables[0].columns).not.toContain("Insertion Size");
    expect(invalidItd.resultTables[0].rows[0][3].value).toBe("INDEL");
  });

  it("renders VAF to one decimal place and preserves missing values", () => {
    const model = buildMyeloSeqDocxModel({
      alterations: [0.046, 49.95, 0, null, ""].map((VAF) => ({ type: "SNV", VAF })),
    });
    expect(model.resultTables[0].rows.map((row) => row[4].value))
      .toEqual(["4.6", "50.0", "0.0", "", ""]);
    expect(buildMyeloSeqDocxModel({ alterations: [{ type: "SNV", VAF: null }] }).resultTables[0].columns)
      .not.toContain("VAF(%)");
  });

  it("renders depth without comma grouping", () => {
    const model = buildMyeloSeqDocxModel({
      alterations: [2753, 2586, 0, null].map((depth) => ({ type: "SNV", depth })),
    });
    expect(model.resultTables[0].rows.map((row) => row[4].value))
      .toEqual(["2753", "2586", "0", ""]);
    expect(buildMyeloSeqDocxModel({ alterations: [{ type: "SNV", depth: null }] }).resultTables[0].columns)
      .not.toContain("Depth");
  });

  it.each([
    [report.alterations, true], [[report.alterations[1]], true],
    [[report.alterations[0]], false], [[], false],
  ])("puts RNA first only when positive: %j", async (alterations, rnaFirst) => {
    const titles = buildMyeloSeqDocxModel({ alterations }).resultTables.map(({ title }) => title);
    expect(titles).toEqual(rnaFirst
      ? ["Targeted RNA Sequencing results", "DNA Sequencing results"]
      : ["DNA Sequencing results", "Targeted RNA Sequencing results"]);
    const { blob } = await new MyeloSeqDocxRenderer().render({ alterations });
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml.indexOf(titles[0])).toBeLessThan(documentXml.indexOf(titles[1]));
  });

  it("omits an unavailable finding identity while retaining Comments", () => {
    const model = buildMyeloSeqDocxModel({
      alterations: [
        { tier: "2", type: "SNV", variant_summary: "Summary only" },
      ],
    });

    expect(model.tierSections[0].findings[0].lines).toEqual([
      { label: "Comments", value: "Summary only" },
    ]);
  });
});

describe("MyeloSeqDocxRenderer output", () => {
  it("returns a real DOCX Blob with semantic WordprocessingML presentation", async () => {
    const result = await new MyeloSeqDocxRenderer().render(report);

    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.mimeType).toBe(DOCX_MIME_TYPE);
    expect(result.blob.type).toBe(DOCX_MIME_TYPE);
    expect(result.extension).toBe(".docx");
    expect(result.filename).toBe("report-CASE-001-Test User.docx");

    const { bytes, documentXml, stylesXml } = await unpackDocumentXml(
      result.blob,
    );
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(documentXml).toContain('<w:pgSz w:w="12240" w:h="15840"');
    expect(documentXml).toContain(
      '<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"',
    );
    expect(stylesXml).toContain('w:ascii="Arial"');
    expect(stylesXml).toContain('<w:sz w:val="20"/>');
    expect(documentXml).toContain('w:fill="0563C1"');
    expect(documentXml).toContain('<w:color w:val="FFFFFF"/>');
    expect(documentXml).toContain("<w:tblBorders>");
    expect(documentXml).toContain('w:val="single"');

    [
      "SPECIMEN",
      "Sample:",
      "Specimen Type:",
      "Clinical History:",
      "DNA Sequencing results",
      "Targeted RNA Sequencing results",
      "Variant:",
      "Gene Fusion:",
      "Breakpoint:",
      "Comments:",
      "BACKGROUND",
      "METHODS",
      "References:",
      "DISCLAIMERS",
    ].forEach((label) => expect(documentXml).toContain(label));
    expect(documentXml).toContain("JAK2 variant summary");
    expect(documentXml).toContain("BCR::ABL1 variant summary");
    expect(documentXml).not.toContain("Tumor sample:");
    expect(documentXml).not.toContain("Must not become Comments");
    expect(documentXml).not.toContain("Extra gOS note");
    expect(documentXml).not.toContain("Ruxolitinib");
    expect(documentXml).not.toContain("interpretations-data");
  });

  it("renders the insufficient-quality message instead of result details when QC fails", async () => {
    const failedReport = {
      ...report,
      metadata: { ...report.metadata, qcEvaluation: "FAIL" },
    };
    const result = await new MyeloSeqDocxRenderer().render(failedReport);
    const { documentXml } = await unpackDocumentXml(result.blob);

    expect(documentXml).toContain("RESULTS");
    expect(documentXml).toContain(
      "DNA/RNA QUANTITY/QUALITY NOT SUFFICIENT",
    );
    expect(documentXml).toContain(
      "Please refer to peripheral blood NGS findings.",
    );
    expect(documentXml).not.toContain("DNA Sequencing results");
    expect(documentXml).not.toContain("Targeted RNA Sequencing results");
    expect(documentXml).not.toContain("Variants are categorized into three tiers");
    expect(documentXml).not.toContain("JAK2 variant summary");
    expect(documentXml).not.toContain("BCR::ABL1 variant summary");
    expect(documentXml).toContain("BACKGROUND");
  });

  it.each([undefined, [], [report.alterations[0]], [report.alterations[1]]])(
    "renders negative entries only for empty sequence groups: %j",
    async (alterations) => {
      const result = await new MyeloSeqDocxRenderer().render({ alterations });
      const { documentXml } = await unpackDocumentXml(result.blob);
      expect(documentXml).toContain("DNA Sequencing results");
      expect(documentXml).toContain("Targeted RNA Sequencing results");
      expect(documentXml.includes("Coding (non-synonymous) variants"))
        .toBe(!alterations?.includes(report.alterations[0]));
      expect(documentXml.includes("The following fusions were detected in the tumor:"))
        .toBe(!alterations?.includes(report.alterations[1]));
      expect(documentXml).toContain(" None.");
    },
  );

  it("keeps long variants intact with fixed page-width columns and character wrapping", async () => {
    const coding = `c.1154_1155ins${"ACGT".repeat(50)}`;
    const input = { alterations: [{ ...report.alterations[0], gene: "CALR", variant: `${coding}, p.K385Nfs*47` }] };
    const model = buildMyeloSeqDocxModel(input);
    expect(model.resultTables[0].columnWidths).toEqual([1188, 3456, 648, 1620, 972, 864, 2052]);
    const { blob } = await new MyeloSeqDocxRenderer().render(input);
    const { documentXml } = await unpackDocumentXml(blob);
    expect(documentXml).toContain(coding);
    expect(documentXml).toContain('<w:tblLayout w:type="fixed"/>');
    expect(documentXml).toMatch(/<w:tblW [^>]*w:w="10800"/);
    expect(documentXml).toMatch(/<w:tcW [^>]*w:w="3456"/);
    // docx wordWrap enables breaking long words by emitting w:wordWrap=0.
    expect(documentXml).toContain('<w:wordWrap w:val="0"/>');
    expect(documentXml).not.toContain("<w:noWrap");
    const minimal = buildMyeloSeqDocxModel({ alterations: [{ gene: "CALR", variant: coding, type: "INDEL" }] });
    expect(minimal.resultTables[0].columnWidths).toHaveLength(4);
    expect(minimal.resultTables[0].columnWidths.reduce((sum, width) => sum + width, 0)).toBe(10800);
  });

  it("prevents mid-symbol wrapping for DNMT3A while other result cells still wrap", async () => {
    const { blob } = await new MyeloSeqDocxRenderer().render({
      alterations: [{ ...report.alterations[0], gene: "DNMT3A" }, report.alterations[1]],
    });
    const { documentXml } = await unpackDocumentXml(blob);
    const cells = documentXml.match(/<w:tc>[\s\S]*?<\/w:tc>/g);
    const geneCell = cells.find((cell) => cell.includes(">DNMT3A</w:t>"));
    // docx omits wordWrap=false: Word's default is to keep words intact.
    expect(geneCell).not.toContain('<w:wordWrap');
    expect(geneCell).toMatch(/<w:tcW [^>]*w:w="1188"/);
    expect(geneCell).not.toContain("<w:br");
    const variantCell = cells.find((cell) => cell.includes(">c.1849G&gt;T, p.V617F</w:t>"));
    expect(variantCell).toContain('<w:wordWrap w:val="0"/>');
    const fusionCell = cells.find((cell) => cell.includes(">BCR(14)::ABL1(2)</w:t>"));
    expect(fusionCell).toContain('<w:wordWrap w:val="0"/>');
  });

  it("accepts an explicit DOCX filename", async () => {
    const result = await new MyeloSeqDocxRenderer().render(report, {
      filename: "reviewed-report.docx",
    });

    expect(result.filename).toBe("reviewed-report.docx");
  });
});
